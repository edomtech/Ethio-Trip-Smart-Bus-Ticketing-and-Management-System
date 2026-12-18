const Discount = require('../models/Discount');
const AuditLog = require('../models/AuditLog');
const { isSuperAdmin: isSuper, toIdString } = require('./tenantScope');

const getCompId = (user) => toIdString(user?.companyId);

const deactivateOtherCompanyDiscounts = async (companyId, excludeId = null) => {
  if (!companyId) return;
  const filter = { companyId, isActive: true };
  if (excludeId) filter._id = { $ne: excludeId };
  await Discount.updateMany(filter, { $set: { isActive: false } });
};

const findEligibleCompanyDiscount = async (companyId, { amount = 0, tripType = 'oneway', routeId = null, code = null } = {}) => {
  if (!companyId) return null;
  const now = new Date();
  const baseQuery = {
    companyId,
    isActive: true,
    startDate: { $lte: now },
    endDate: { $gte: now },
  };
  if (code && String(code).trim()) {
    baseQuery.code = String(code).toUpperCase().trim();
  }

  const candidates = await Discount.find(baseQuery).sort('-updatedAt -createdAt');
  if (!candidates || candidates.length === 0) return null;

  const reqTripType = tripType === 'round' ? 'round' : 'oneway';
  const numericAmount = Number(amount || 0);

  for (const discountObj of candidates) {
    const tripTypeMatches = !discountObj.tripType || discountObj.tripType === 'all' || discountObj.tripType === reqTripType;
    const routeMatches = !discountObj.route || (routeId && String(discountObj.route) === String(routeId));
    const amountMatches = !discountObj.minAmount || numericAmount >= Number(discountObj.minAmount || 0);

    if (tripTypeMatches && routeMatches && amountMatches) {
      const discountAmount = discountObj.discountType === 'percentage'
        ? Math.round((numericAmount * discountObj.discountValue) / 100)
        : Math.min(discountObj.discountValue, numericAmount);
      return {
        discountObj,
        discountAmount,
        appliedDiscountCode: discountObj.code,
      };
    }
  }
  return null;
};

const getDiscounts = async (user, queryParams = {}) => {
  const query = {};
  if (!isSuper(user)) {
    const userCompanyId = getCompId(user);
    if (!userCompanyId) {
      const err = new Error('Company ID required');
      err.statusCode = 403;
      throw err;
    }
    query.companyId = userCompanyId;
  } else if (queryParams.companyId) {
    query.companyId = queryParams.companyId;
  }

  return Discount.find(query).populate('route').sort('-createdAt');
};

const createDiscount = async (discountData, user) => {
  let companyId = isSuper(user) ? (discountData.companyId || getCompId(user)) : getCompId(user);
  if (!companyId) {
    const err = new Error('Company ID is required to create a discount');
    err.statusCode = 400;
    throw err;
  }

  const { code, name, discountType, discountValue, tripType, route, minAmount, durationDays, startDate, endDate, isActive, holidayTag, showOnHomePage } = discountData;
  if (!code || !name || discountValue === undefined) {
    const err = new Error('Code, Name, and Discount Value are required');
    err.statusCode = 400;
    throw err;
  }

  const numericValue = Number(discountValue);
  const resolvedType = discountType || 'percentage';
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    const err = new Error('Discount value must be greater than 0');
    err.statusCode = 400;
    throw err;
  }
  if (resolvedType === 'percentage' && numericValue > 100) {
    const err = new Error('Percentage discount cannot exceed 100%');
    err.statusCode = 400;
    throw err;
  }

  const existing = await Discount.findOne({ companyId, code: code.toUpperCase().trim() });
  if (existing) {
    const err = new Error('A discount with this code already exists for your company');
    err.statusCode = 400;
    throw err;
  }

  let validatedRoute = null;
  if (route) {
    const Route = require('../models/Route');
    validatedRoute = await Route.findOne({ _id: route, companyId }).select('_id');
    if (!validatedRoute) {
      const err = new Error('The selected route does not belong to your company');
      err.statusCode = 400;
      throw err;
    }
  }

  const parsedStart = startDate ? new Date(startDate) : new Date();
  let parsedDays = durationDays !== undefined && durationDays !== '' ? Number(durationDays) : null;
  if (parsedDays !== null && (!Number.isFinite(parsedDays) || parsedDays < 1)) {
    const err = new Error('Discount stay duration must be at least 1 day');
    err.statusCode = 400;
    throw err;
  }

  let parsedEnd;
  if (parsedDays !== null) {
    parsedEnd = new Date(parsedStart.getTime() + parsedDays * 24 * 60 * 60 * 1000);
  } else if (endDate) {
    parsedEnd = new Date(endDate);
    parsedDays = Math.max(1, Math.ceil((parsedEnd.getTime() - parsedStart.getTime()) / (24 * 60 * 60 * 1000)));
  } else {
    parsedDays = 30;
    parsedEnd = new Date(parsedStart.getTime() + parsedDays * 24 * 60 * 60 * 1000);
  }

  const shouldBeActive = isActive !== undefined ? Boolean(isActive) : true;
  if (shouldBeActive) {
    await deactivateOtherCompanyDiscounts(companyId);
  }

  const discount = await Discount.create({
    companyId,
    code: code.toUpperCase().trim(),
    name: String(name).trim(),
    discountType: resolvedType,
    discountValue: numericValue,
    tripType: tripType || 'round',
    route: validatedRoute ? validatedRoute._id : null,
    minAmount: Number(minAmount || 0),
    durationDays: parsedDays,
    startDate: parsedStart,
    endDate: parsedEnd,
    isActive: shouldBeActive,
    holidayTag: holidayTag || 'None',
    showOnHomePage: Boolean(showOnHomePage),
  });

  await AuditLog.create({
    user: user._id,
    userEmail: user.email,
    userRole: user.role,
    companyId,
    action: 'DISCOUNT_CREATED',
    entityType: 'Discount',
    entityId: discount._id.toString(),
    details: { code: discount.code, discountValue },
  }).catch(() => {});

  return discount;
};

const getPublicDiscounts = async () => {
  const now = new Date();
  return Discount.find({
    isActive: true,
    showOnHomePage: true,
    startDate: { $lte: now },
    endDate: { $gte: now },
  })
    .populate('companyId', 'companyName name logo')
    .populate('route')
    .sort('-createdAt');
};

const toggleDiscount = async (discountId, user) => {
  const discount = await Discount.findById(discountId);
  if (!discount) {
    const err = new Error('Discount not found');
    err.statusCode = 404;
    throw err;
  }

  if (!isSuper(user)) {
    const userCompanyId = getCompId(user);
    if (userCompanyId !== discount.companyId.toString()) {
      const err = new Error('Access denied to this discount');
      err.statusCode = 403;
      throw err;
    }
  }

  discount.isActive = !discount.isActive;
  if (discount.isActive) {
    await deactivateOtherCompanyDiscounts(discount.companyId, discount._id);
  }
  await discount.save();

  return discount;
};

const updateDiscount = async (discountId, updateData, user) => {
  const discount = await Discount.findById(discountId);
  if (!discount) {
    const err = new Error('Discount not found');
    err.statusCode = 404;
    throw err;
  }

  if (!isSuper(user)) {
    const userCompanyId = getCompId(user);
    if (!userCompanyId || userCompanyId !== discount.companyId.toString()) {
      const err = new Error('Access denied to this discount');
      err.statusCode = 403;
      throw err;
    }
  }

  const editable = ['name', 'discountType', 'discountValue', 'tripType', 'minAmount', 'durationDays', 'startDate', 'endDate', 'isActive', 'holidayTag', 'showOnHomePage'];
  for (const field of editable) {
    if (updateData[field] !== undefined) discount[field] = updateData[field];
  }

  if (updateData.code) {
    const normalizedCode = String(updateData.code).toUpperCase().trim();
    const duplicate = await Discount.findOne({ _id: { $ne: discount._id }, companyId: discount.companyId, code: normalizedCode });
    if (duplicate) {
      const err = new Error('A discount with this code already exists for your company');
      err.statusCode = 400;
      throw err;
    }
    discount.code = normalizedCode;
  }

  if (updateData.discountValue !== undefined || updateData.discountType !== undefined) {
    const val = Number(discount.discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      const err = new Error('Discount value must be greater than 0');
      err.statusCode = 400;
      throw err;
    }
    if (discount.discountType === 'percentage' && val > 100) {
      const err = new Error('Percentage discount cannot exceed 100%');
      err.statusCode = 400;
      throw err;
    }
    discount.discountValue = val;
  }

  if (updateData.durationDays !== undefined && updateData.durationDays !== '') {
    const days = Number(updateData.durationDays);
    if (!Number.isFinite(days) || days < 1) {
      const err = new Error('Discount stay duration must be at least 1 day');
      err.statusCode = 400;
      throw err;
    }
    const now = new Date();
    const wasExpired = discount.endDate && new Date(discount.endDate) < now;
    const baseStart = updateData.startDate
      ? new Date(updateData.startDate)
      : (wasExpired && discount.isActive ? now : (discount.startDate ? new Date(discount.startDate) : now));
    discount.durationDays = days;
    discount.startDate = baseStart;
    if (!updateData.endDate) {
      discount.endDate = new Date(baseStart.getTime() + days * 24 * 60 * 60 * 1000);
    }
  }

  if (updateData.route !== undefined) {
    if (!updateData.route) {
      discount.route = null;
    } else {
      const Route = require('../models/Route');
      const validatedRoute = await Route.findOne({ _id: updateData.route, companyId: discount.companyId }).select('_id');
      if (!validatedRoute) {
        const err = new Error('The selected route does not belong to your company');
        err.statusCode = 400;
        throw err;
      }
      discount.route = validatedRoute._id;
    }
  }

  if (discount.isActive) {
    await deactivateOtherCompanyDiscounts(discount.companyId, discount._id);
  }

  await discount.save();

  await AuditLog.create({
    user: user._id,
    userEmail: user.email,
    userRole: user.role,
    companyId: discount.companyId,
    action: 'DISCOUNT_UPDATED',
    entityType: 'Discount',
    entityId: discount._id.toString(),
    details: { code: discount.code },
  }).catch(() => {});

  return discount;
};

const deleteDiscount = async (discountId, user) => {
  const discount = await Discount.findById(discountId);
  if (!discount) {
    const err = new Error('Discount not found');
    err.statusCode = 404;
    throw err;
  }

  if (!isSuper(user)) {
    const userCompanyId = getCompId(user);
    if (userCompanyId !== discount.companyId.toString()) {
      const err = new Error('Access denied to this discount');
      err.statusCode = 403;
      throw err;
    }
  }

  await Discount.findByIdAndDelete(discount._id);

  await AuditLog.create({
    user: user._id,
    userEmail: user.email,
    userRole: user.role,
    companyId: discount.companyId,
    action: 'DISCOUNT_DELETED',
    entityType: 'Discount',
    entityId: discount._id.toString(),
    details: { code: discount.code },
  }).catch(() => {});

  return { success: true, message: 'Discount deleted successfully' };
};

const getActiveDiscountsByCompany = async (companyId) => {
  if (!companyId) return [];
  const now = new Date();
  return Discount.find({
    companyId,
    isActive: true,
    startDate: { $lte: now },
    endDate: { $gte: now },
  })
    .populate('route')
    .sort('-createdAt');
};

const validateDiscount = async ({ code, companyId, amount = 0, tripType = 'oneway', routeId = null }) => {
  if (!code || !String(code).trim()) {
    const err = new Error('Please enter a promo code');
    err.statusCode = 400;
    throw err;
  }

  const normalizedCode = String(code).toUpperCase().trim();
  const query = { code: normalizedCode };
  if (companyId) query.companyId = companyId;

  const discount = await Discount.findOne(query).populate('route');
  if (!discount) {
    const err = new Error('Invalid promo code for this bus operator');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  if (!discount.isActive) {
    const err = new Error('This discount is currently disabled');
    err.statusCode = 400;
    throw err;
  }
  if (discount.startDate && now < new Date(discount.startDate)) {
    const err = new Error('This promotion has not started yet');
    err.statusCode = 400;
    throw err;
  }
  if (discount.endDate && now > new Date(discount.endDate)) {
    const err = new Error('This promo code has expired');
    err.statusCode = 400;
    throw err;
  }

  const reqTripType = tripType === 'round' ? 'round' : 'oneway';
  if (discount.tripType && discount.tripType !== 'all' && discount.tripType !== reqTripType) {
    const label = discount.tripType === 'round' ? 'round-trip' : 'one-way';
    const err = new Error(`This promo code is valid for ${label} bookings only`);
    err.statusCode = 400;
    throw err;
  }

  if (discount.route && routeId && String(discount.route._id || discount.route) !== String(routeId)) {
    const err = new Error('This promo code is not valid for the selected route');
    err.statusCode = 400;
    throw err;
  }

  const numericAmount = Number(amount || 0);
  if (discount.minAmount && numericAmount < discount.minAmount) {
    const err = new Error(`Minimum booking fare of ETB ${discount.minAmount} is required for this promo code`);
    err.statusCode = 400;
    throw err;
  }

  const discountAmount = discount.discountType === 'percentage'
    ? Math.round((numericAmount * discount.discountValue) / 100)
    : Math.min(discount.discountValue, numericAmount);

  return {
    valid: true,
    discount,
    discountAmount,
    finalAmount: Math.max(0, numericAmount - discountAmount),
  };
};

module.exports = {
  getDiscounts,
  getPublicDiscounts,
  getActiveDiscountsByCompany,
  validateDiscount,
  createDiscount,
  updateDiscount,
  toggleDiscount,
  deleteDiscount,
  findEligibleCompanyDiscount,
};
