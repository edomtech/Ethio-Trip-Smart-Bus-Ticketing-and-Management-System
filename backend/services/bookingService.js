const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Schedule = require('../models/Schedule');
const Ticket = require('../models/Ticket');
const Discount = require('../models/Discount');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const ticketService = require('./ticketService');
const { BOOKING_STATUS, PAYMENT_STATUS, TICKET_STATUS } = require('../constants/statuses');
const { ROLES } = require('../constants/roles');


const COMPANY_SCOPED_ROLES = [ROLES.COMPANY_ADMIN, ROLES.COMPANY_STAFF, ROLES.CONDUCTOR];


const assertBookingAccess = (booking, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (user.role === ROLES.SUPER_ADMIN) return;

  const actorCompanyId = user.companyId?._id
    ? user.companyId._id.toString()
    : user.companyId
      ? user.companyId.toString()
      : null;

  if (COMPANY_SCOPED_ROLES.includes(user.role)) {
    if (!actorCompanyId) {
      const err = new Error('Access denied: your account is not assigned to any transport company');
      err.statusCode = 403;
      throw err;
    }

    const bookingCompanyId = booking.companyId?._id
      ? booking.companyId._id.toString()
      : booking.companyId
        ? booking.companyId.toString()
        : null;

    if (!bookingCompanyId || bookingCompanyId !== actorCompanyId) {
      const err = new Error('Access denied: this booking belongs to another transport company');
      err.statusCode = 403;
      throw err;
    }
    return;
  }

  if (user.role === ROLES.PASSENGER) {
    const ownerId = booking.user?._id || booking.user;
    if (!ownerId || ownerId.toString() !== user._id.toString()) {
      const err = new Error('Access denied to this booking');
      err.statusCode = 403;
      throw err;
    }
    return;
  }

  const err = new Error('Access denied: your account role cannot access bookings');
  err.statusCode = 403;
  throw err;
};


const getScheduleDepartureDate = (schedule) => {
  if (!schedule) return null;
  const rawDate = schedule.date;
  const rawTime = schedule.departureTime;
  if (!rawDate) return null;

  const isoMatch = String(rawDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = isoMatch
    ? new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]))
    : new Date(rawDate);
  if (isNaN(d.getTime())) return null;

  if (rawTime && typeof rawTime === 'string') {
    const match = rawTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (match) {
      let hours = parseInt(match[1], 10);
      const minutes = parseInt(match[2], 10);
      const meridiem = match[3] ? match[3].toUpperCase() : null;
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
      d.setHours(hours, minutes, 0, 0);
    }
  }
  return d;
};

const STANDARD_HOLD_MINUTES = parseInt(process.env.SEAT_HOLD_MINUTES || '15', 10);
const NEAR_DEPARTURE_CUTOFF_MINUTES = 10;
const NEAR_DEPARTURE_HOLD_MINUTES = 1;

const computeBookingHoldExpiry = (departureDate, now = new Date()) => {
  const standardMs = STANDARD_HOLD_MINUTES * 60 * 1000;
  const cutoffMs = NEAR_DEPARTURE_CUTOFF_MINUTES * 60 * 1000;
  const immediateMs = NEAR_DEPARTURE_HOLD_MINUTES * 60 * 1000;

  if (!departureDate || isNaN(departureDate.getTime())) {
    return {
      expired: false,
      isNearDeparture: false,
      holdMinutes: STANDARD_HOLD_MINUTES,
      expiresAt: new Date(now.getTime() + standardMs),
    };
  }

  const msToDeparture = departureDate.getTime() - now.getTime();
  if (msToDeparture <= 0) {
    return {
      expired: true,
      isNearDeparture: true,
      holdMinutes: 0,
      expiresAt: now,
    };
  }

  // Within 10 minutes before departure: standard 15-min hold no longer applies;
  // unpaid bookings automatically cancel in 1 minute.
  if (msToDeparture <= cutoffMs) {
    const expiresAt = new Date(Math.min(departureDate.getTime(), now.getTime() + immediateMs));
    return {
      expired: false,
      isNearDeparture: true,
      holdMinutes: NEAR_DEPARTURE_HOLD_MINUTES,
      expiresAt,
    };
  }

  // Before the 10-minute cutoff: 15-min hold, capped at 1 minute past the 10-min cutoff
  const cutoffPlusOneMs = departureDate.getTime() - cutoffMs + immediateMs;
  const expiresAt = new Date(Math.min(now.getTime() + standardMs, cutoffPlusOneMs));
  const actualHoldMinutes = Math.max(1, Math.round((expiresAt.getTime() - now.getTime()) / 60000));

  return {
    expired: false,
    isNearDeparture: false,
    holdMinutes: actualHoldMinutes,
    expiresAt,
  };
};

let lastCleanerRunAt = 0;
let cleanerRunningPromise = null;

const checkAndExpirePendingBookings = async () => {
  if (cleanerRunningPromise) return cleanerRunningPromise;
  cleanerRunningPromise = (async () => {
    try {
      if (mongoose.connection.readyState !== 1) return;
      lastCleanerRunAt = Date.now();
      const now = new Date();

      const pendingBookings = await Booking.find({
        status: BOOKING_STATUS.PENDING_PAYMENT,
        receiptStatus: { $ne: 'PENDING' },
      })
        .populate('schedule returnLeg.schedule')
        .limit(500);

      const toExpire = [];
      for (const b of pendingBookings) {
        const dep = getScheduleDepartureDate(b.schedule);
        const isPastExpiry = b.expiresAt && new Date(b.expiresAt) <= now;
        const isPastDeparture = dep && dep <= now;
        // Safety check for any booking inside final 9 min (1 min past the 10-min cutoff)
        const isPastNearDepGrace =
          dep &&
          dep.getTime() - now.getTime() <= (NEAR_DEPARTURE_CUTOFF_MINUTES - NEAR_DEPARTURE_HOLD_MINUTES) * 60 * 1000 &&
          (!b.expiresAt || new Date(b.expiresAt).getTime() > dep.getTime() - (NEAR_DEPARTURE_CUTOFF_MINUTES - NEAR_DEPARTURE_HOLD_MINUTES) * 60 * 1000);

        if (isPastExpiry || isPastDeparture || isPastNearDepGrace) {
          const isNearDep = Boolean(
            dep && dep.getTime() - now.getTime() <= NEAR_DEPARTURE_CUTOFF_MINUTES * 60 * 1000
          );
          toExpire.push({ booking: b, isNearDep });
        }
      }

      const Payment = require('../models/Payment');

      for (const { booking, isNearDep } of toExpire) {
        const reasonCode = isNearDep
          ? 'NEAR_DEPARTURE_1MIN_AUTO_CANCELLED'
          : 'PAYMENT_TIMEOUT_AUTO_CANCELLED';

        const claimed = await Booking.findOneAndUpdate(
          { _id: booking._id, status: BOOKING_STATUS.PENDING_PAYMENT },
          {
            $set: {
              status: BOOKING_STATUS.CANCELLED,
              paymentStatus: PAYMENT_STATUS.CANCELLED,
              cancellationReason: reasonCode,
              cancelledAt: now,
            },
          },
          { new: true }
        );

        if (!claimed) continue;

        if (booking.schedule && booking.selectedSeats?.length) {
          await atomicallyReleaseSeats(booking.schedule?._id || booking.schedule, booking.selectedSeats);
        }

        if (booking.returnLeg?.schedule && booking.returnLeg?.seats?.length) {
          await atomicallyReleaseSeats(booking.returnLeg.schedule?._id || booking.returnLeg.schedule, booking.returnLeg.seats);
        }

        await Ticket.updateMany({ booking: booking._id }, { status: TICKET_STATUS.CANCELLED });
        await Payment.updateMany(
          { booking: booking._id, status: PAYMENT_STATUS.PENDING },
          { status: PAYMENT_STATUS.CANCELLED }
        ).catch(() => {});

        if (booking.user) {
          const notifMessage = isNearDep
            ? `Your unpaid booking ${booking.ticketNumber} was automatically cancelled after 1 minute because departure is less than 10 minutes away. Your reserved seat(s) have been released.`
            : `Your booking ${booking.ticketNumber} was automatically cancelled because payment was not completed within the 15-minute hold window. Your reserved seat(s) have been released.`;

          await Notification.create({
            user: booking.user,
            companyId: booking.companyId,
            type: 'cancellation',
            title: 'Booking Auto-Cancelled (Unpaid Hold Expired)',
            message: notifMessage,
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.error('[BookingService] Error checking expired bookings:', err.message);
    } finally {
      cleanerRunningPromise = null;
    }
  })();

  return cleanerRunningPromise;
};

const checkAndExpirePendingBookingsThrottled = async () => {
  if (Date.now() - lastCleanerRunAt > 5000) {
    await checkAndExpirePendingBookings();
  }
};

const cleanerInterval = setInterval(checkAndExpirePendingBookings, 15 * 1000);
if (cleanerInterval.unref) cleanerInterval.unref();


const atomicallyReserveSeats = async (scheduleId, seatsToReserve) => {
  const schedule = await Schedule.findById(scheduleId).populate('bus');
  if (!schedule) {
    const err = new Error('Schedule not found');
    err.statusCode = 404;
    throw err;
  }

  if (schedule.status !== 'scheduled') {
    const err = new Error('This trip is not open for booking');
    err.statusCode = 400;
    throw err;
  }

  const seatsStr = [...new Set(seatsToReserve.map((s) => String(s).trim()).filter(Boolean))];
  if (seatsStr.length === 0) {
    const err = new Error('No valid seats selected');
    err.statusCode = 400;
    throw err;
  }

  const capacity = schedule.bus?.capacity ?? schedule.totalSeats ?? null;
  if (capacity && seatsStr.length > capacity) {
    const err = new Error('You cannot book more seats than the bus capacity');
    err.statusCode = 400;
    throw err;
  }

  const updatedSchedule = await Schedule.findOneAndUpdate(
    {
      _id: scheduleId,
      status: 'scheduled',
      $expr: { $gte: [{ $ifNull: ['$availableSeats', 0] }, seatsStr.length] },
      bookedSeats: { $nin: seatsStr },
    },
    {
      $push: { bookedSeats: { $each: seatsStr } },
      $inc: { availableSeats: -seatsStr.length },
    },
    { new: true }
  ).populate('bus route companyId');

  if (!updatedSchedule) {
    const err = new Error('One or more of the selected seats is no longer available. Please choose again.');
    err.statusCode = 409;
    throw err;
  }

  return updatedSchedule;
};


const atomicallyReleaseSeats = async (scheduleId, seatsToRelease) => {
  const seatsStr = seatsToRelease.map(String);
  const schedule = await Schedule.findById(scheduleId).populate('bus');
  if (!schedule) return;
  const remainingBooked = (schedule.bookedSeats || []).filter((s) => !seatsStr.includes(String(s)));
  const maxSeats = schedule.bus?.capacity || schedule.totalSeats || 45;
  const nextAvailable = Math.min(maxSeats, Math.max(0, maxSeats - remainingBooked.length));
  await Schedule.findByIdAndUpdate(scheduleId, {
    $set: {
      bookedSeats: remainingBooked,
      availableSeats: nextAvailable,
    },
  });
};


const createBooking = async (bookingData, authenticatedUser) => {
  await checkAndExpirePendingBookings();

  const {
    scheduleId,
    outboundScheduleId,
    selectedSeats,
    outboundSeats,
    returnScheduleId,
    returnSeats,
    discountCode,
    passengerDetails,
    tripType,
  } = bookingData;

  const primaryScheduleId = outboundScheduleId || scheduleId;
  const primarySeats = outboundSeats || selectedSeats;

  if (!primaryScheduleId || !primarySeats || !primarySeats.length) {
    const err = new Error('Departure schedule and seat selection are required');
    err.statusCode = 400;
    throw err;
  }

  const outboundSchedule = await atomicallyReserveSeats(primaryScheduleId, primarySeats);
  if (!outboundSchedule) {
    const err = new Error('One or more selected departure seats were just booked by another passenger. Please choose different seats.');
    err.statusCode = 409;
    throw err;
  }

  const isRound = tripType === 'round' && returnScheduleId && returnSeats && returnSeats.length > 0;
  let returnSchedule = null;

  if (isRound) {
    returnSchedule = await atomicallyReserveSeats(returnScheduleId, returnSeats);
    if (!returnSchedule) {
      await atomicallyReleaseSeats(primaryScheduleId, primarySeats);
      const err = new Error('One or more selected return seats are no longer available. Please choose different seats.');
      err.statusCode = 409;
      throw err;
    }

    if (returnSchedule.date < outboundSchedule.date) {
      await atomicallyReleaseSeats(primaryScheduleId, primarySeats);
      await atomicallyReleaseSeats(returnScheduleId, returnSeats);
      const err = new Error('Return travel date must be on or after outbound departure date');
      err.statusCode = 400;
      throw err;
    }
  }

  const companyId = outboundSchedule.companyId?._id || outboundSchedule.companyId;

  const outboundFare = outboundSchedule.price * primarySeats.length;
  const returnFare = isRound ? returnSchedule.price * returnSeats.length : 0;
  const baseFare = outboundFare + returnFare;

  const { findEligibleCompanyDiscount } = require('./discountService');
  const outboundRouteId = String(outboundSchedule.route?._id || outboundSchedule.route || '');
  const cleanCode = discountCode && discountCode !== 'ROUNDTRIP10' ? discountCode : null;
  const matchedDiscount = await findEligibleCompanyDiscount(companyId, {
    amount: baseFare,
    tripType: isRound ? 'round' : 'oneway',
    routeId: outboundRouteId,
    code: cleanCode,
  });

  let discountAmount = matchedDiscount ? matchedDiscount.discountAmount : 0;
  let appliedDiscountCode = matchedDiscount ? matchedDiscount.appliedDiscountCode : '';

  if (isRound && discountAmount === 0) {
    discountAmount = Math.round(baseFare * 0.1);
    appliedDiscountCode = 'ROUNDTRIP10';
  }

  const totalPrice = Math.max(0, baseFare - discountAmount);

  const outboundDeparture = getScheduleDepartureDate(outboundSchedule);
  const isPaidDirectly =
    bookingData.paymentStatus === 'PAID' ||
    authenticatedUser.role === 'company_staff' ||
    authenticatedUser.role === 'company_admin' ||
    bookingData.bookingChannel === 'counter' ||
    bookingData.bookingChannel === 'walk_in';

  const now = new Date();
  const holdInfo = computeBookingHoldExpiry(outboundDeparture, now);
  if (!isPaidDirectly && holdInfo.expired) {
    await atomicallyReleaseSeats(primaryScheduleId, primarySeats);
    if (isRound) await atomicallyReleaseSeats(returnScheduleId, returnSeats);
    const err = new Error('This trip has already departed and is no longer open for online booking.');
    err.statusCode = 400;
    throw err;
  }

  const holdMinutes = holdInfo.holdMinutes;
  const expiresAt = isPaidDirectly ? null : holdInfo.expiresAt;

  const passengerData = {
    name: (passengerDetails?.name || passengerDetails?.fullName || authenticatedUser.name || 'Passenger').trim(),
    phone: (passengerDetails?.phone || authenticatedUser.phone || '').trim(),
    email: (passengerDetails?.email || authenticatedUser.email || '').trim().toLowerCase(),
    gender: passengerDetails?.gender || 'Male',
    age: passengerDetails?.age || '',
  };

  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ticketNumber = `ETH-${ts}-${rand}`;

  const initialBookingStatus = isPaidDirectly ? BOOKING_STATUS.CONFIRMED : BOOKING_STATUS.PENDING_PAYMENT;
  const initialPaymentStatus = isPaidDirectly ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.PENDING;

  const booking = await Booking.create({
    companyId,
    ticketNumber,
    schedule: outboundSchedule._id,
    passenger: passengerData,
    user: authenticatedUser._id,
    selectedSeats: primarySeats.map(String),
    baseFare,
    discountAmount,
    discountCode: appliedDiscountCode,
    totalPrice,
    tripType: isRound ? 'round' : 'oneway',
    status: initialBookingStatus,
    paymentStatus: initialPaymentStatus,
    paymentMethod: bookingData.paymentMethod || (isPaidDirectly ? 'Cash' : undefined),
    bookingChannel: bookingData.bookingChannel || (isPaidDirectly ? 'walk_in' : 'online'),
    expiresAt,
    outboundLeg: {
      schedule: outboundSchedule._id,
      bus: outboundSchedule.bus?._id || outboundSchedule.bus,
      route: outboundSchedule.route?._id || outboundSchedule.route,
      date: outboundSchedule.date,
      departureTime: outboundSchedule.departureTime,
      seats: primarySeats.map(String),
      price: outboundFare,
      status: 'CONFIRMED',
    },
    returnLeg: isRound ? {
      schedule: returnSchedule._id,
      bus: returnSchedule.bus?._id || returnSchedule.bus,
      route: returnSchedule.route?._id || returnSchedule.route,
      date: returnSchedule.date,
      departureTime: returnSchedule.departureTime,
      seats: returnSeats.map(String),
      price: returnFare,
      status: 'CONFIRMED',
    } : undefined,
  });

  if (isPaidDirectly) {
    const Payment = require('../models/Payment');
    await Payment.create({
      booking: booking._id,
      user: authenticatedUser._id,
      companyId,
      amount: totalPrice,
      currency: 'ETB',
      method: bookingData.paymentMethod || 'Cash',
      status: PAYMENT_STATUS.PAID,
      transactionId: `TXN-${ticketNumber}`,
    }).catch(() => {});
  }

  await AuditLog.create({
    user: authenticatedUser._id,
    userEmail: authenticatedUser.email,
    userRole: authenticatedUser.role,
    companyId,
    action: isPaidDirectly ? 'COUNTER_BOOKING_ISSUED' : 'BOOKING_CREATED',
    entityType: 'Booking',
    entityId: booking._id.toString(),
    details: {
      ticketNumber,
      seats: primarySeats,
      totalPrice,
      tripType: isRound ? 'round' : 'oneway',
      paymentStatus: initialPaymentStatus,
      paymentMethod: bookingData.paymentMethod || (isPaidDirectly ? 'Cash' : undefined),
    },
  }).catch(() => {});

  try {
    await ticketService.generateTicketsForBooking(booking, isPaidDirectly ? 'ACTIVE' : 'PENDING');
  } catch (err) {
    console.error('Failed to generate initial tickets for booking:', err.message);
  }

  const populated = await Booking.findById(booking._id)
    .populate('companyId', 'companyName logo cancellationPolicy phone email paymentMethods payment')
    .populate({ path: 'schedule', populate: ['bus', 'route'] })
    .populate({ path: 'outboundLeg.schedule', populate: ['bus', 'route'] })
    .populate({ path: 'returnLeg.schedule', populate: ['bus', 'route'] });

  if (isPaidDirectly && passengerData.email) {
    const emailService = require('./emailService');
    Ticket.find({ booking: booking._id }).then((tickets) => {
      const primaryTicket = tickets[0] || {};
      return emailService.sendTicketEmail(passengerData.email, primaryTicket, populated);
    }).catch((err) => {
      console.warn('[BookingService] Failed to send ticket email on direct counter booking:', err.message);
    });
  }

  return { booking: populated, expiresAt, holdMinutes, isNearDeparture: holdInfo.isNearDeparture };
};

const getBookingById = async (bookingId, user) => {
  await checkAndExpirePendingBookingsThrottled();
  const booking = await Booking.findById(bookingId)
    .populate('companyId', 'companyName logo cancellationPolicy phone email paymentMethods payment')
    .populate({ path: 'schedule', populate: ['bus', 'route'] })
    .populate({ path: 'outboundLeg.schedule', populate: ['bus', 'route'] })
    .populate({ path: 'returnLeg.schedule', populate: ['bus', 'route'] });

  if (!booking) {
    const err = new Error('Booking not found');
    err.statusCode = 404;
    throw err;
  }

  assertBookingAccess(booking, user);

  return booking;
};

const cancelBooking = async (bookingId, user, reason) => {
  const booking = await getBookingById(bookingId, user);

  if ([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.REFUNDED, BOOKING_STATUS.EXPIRED].includes(booking.status)) {
    const err = new Error(`Booking is already ${booking.status}`);
    err.statusCode = 400;
    throw err;
  }

  booking.status = BOOKING_STATUS.CANCELLED;
  booking.cancellationReason = reason || 'Cancelled by passenger';
  booking.cancelledAt = new Date();
  await booking.save();

  if (booking.schedule && booking.selectedSeats?.length) {
    await atomicallyReleaseSeats(booking.schedule, booking.selectedSeats);
  }
  if (booking.returnLeg?.schedule && booking.returnLeg?.seats?.length) {
    await atomicallyReleaseSeats(booking.returnLeg.schedule, booking.returnLeg.seats);
  }

  await Ticket.updateMany({ booking: booking._id }, { status: TICKET_STATUS.CANCELLED });

  await AuditLog.create({
    user: user._id,
    userEmail: user.email,
    userRole: user.role,
    companyId: booking.companyId?._id || booking.companyId,
    action: 'BOOKING_CANCELLED',
    entityType: 'Booking',
    entityId: booking._id.toString(),
    details: { reason },
  }).catch(() => {});

  return booking;
};

const getUserBookings = async (userId) => {
  await checkAndExpirePendingBookingsThrottled();
  return Booking.find({ user: userId })
    .populate('companyId', 'companyName logo phone email paymentMethods payment')
    .populate({ path: 'schedule', populate: ['bus', 'route'] })
    .populate({ path: 'outboundLeg.schedule', populate: ['bus', 'route'] })
    .populate({ path: 'returnLeg.schedule', populate: ['bus', 'route'] })
    .sort({ createdAt: -1 });
};

const getCompanyBookings = async (companyId, queryParams = {}) => {
  await checkAndExpirePendingBookingsThrottled();
  const filter = { companyId };
  if (queryParams.status) filter.status = queryParams.status;
  if (queryParams.paymentStatus) filter.paymentStatus = queryParams.paymentStatus;

  return Booking.find(filter)
    .populate('user', 'name email phone')
    .populate({ path: 'schedule', populate: ['bus', 'route'] })
    .sort({ createdAt: -1 });
};

const getAllBookingsSuperAdmin = async (queryParams = {}) => {
  await checkAndExpirePendingBookingsThrottled();
  const filter = {};
  if (queryParams.companyId) filter.companyId = queryParams.companyId;
  if (queryParams.status) filter.status = queryParams.status;
  if (queryParams.paymentStatus) filter.paymentStatus = queryParams.paymentStatus;

  return Booking.find(filter)
    .populate('companyId', 'companyName')
    .populate('user', 'name email phone')
    .populate({ path: 'schedule', populate: ['bus', 'route'] })
    .sort({ createdAt: -1 });
};

module.exports = {
  checkAndExpirePendingBookings,
  checkAndExpirePendingBookingsThrottled,
  computeBookingHoldExpiry,
  getScheduleDepartureDate,
  atomicallyReserveSeats,
  atomicallyReleaseSeats,
  createBooking,
  getBookingById,
  cancelBooking,
  getUserBookings,
  getCompanyBookings,
  getAllBookingsSuperAdmin,
  assertBookingAccess,
};
