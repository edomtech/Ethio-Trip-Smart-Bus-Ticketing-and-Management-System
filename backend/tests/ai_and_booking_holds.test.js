'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const aiService = require('../services/aiService');
const { computeBookingHoldExpiry } = require('../services/bookingService');
const { normalizeEthiopianPhone, validatePasswordStrength } = require('../services/authService');

describe('Static JSON NLP Retrieval AI', () => {
  test('Detects English, Amharic, and Afaan Oromoo', () => {
    assert.equal(aiService.detectLanguage('How do I book a bus ticket?'), 'en');
    assert.equal(aiService.detectLanguage('ከአዲስ አበባ ወደ ባህር ዳር ትኬት'), 'am');
    assert.equal(aiService.detectLanguage('Finfinnee irraa gara Baahir Daar boru'), 'om');
  });

  test('Extracts origin, destination, date, and passengers across languages', () => {
    const en = aiService.extractSearchParameters('Bus from Addis Ababa to Hawassa tomorrow for 2 passengers');
    assert.equal(en.origin, 'Addis Ababa');
    assert.equal(en.destination, 'Hawassa');
    assert.equal(en.passengers, 2);

    const am = aiService.extractSearchParameters('ነገ ከአዲስ አበባ ወደ ባህር ዳር አውቶቡስ');
    assert.equal(am.origin, 'Addis Ababa');
    assert.equal(am.destination, 'Bahir Dar');

    const om = aiService.extractSearchParameters('Finfinnee irraa gara Hawaasaa boru');
    assert.equal(om.origin, 'Addis Ababa');
    assert.equal(om.destination, 'Hawassa');
  });

  test('Retrieves correct static JSON intent for seat hold, payments, and refunds', async () => {
    const holdRes = await aiService.askAssistant('What happens if I forget to pay during seat hold?');
    assert.equal(holdRes.intent, 'seat_hold_policy');
    assert.match(holdRes.reply, /15 minutes/i);
    assert.match(holdRes.reply, /1 minute/i);

    const payRes = await aiService.askAssistant('How can I pay with Chapa or Telebirr?');
    assert.equal(payRes.intent, 'payment_methods');
    assert.match(payRes.reply, /Chapa/i);

    const refResAm = await aiService.askAssistant('ስረዛ እና ተመላሽ ገንዘብ እንዴት ነው?');
    assert.equal(refResAm.intent, 'cancellation_refund');
    assert.equal(refResAm.language, 'am');

    const bookResOm = await aiService.askAssistant('Akkamittin tikkeettii qabadha?');
    assert.equal(bookResOm.intent, 'booking_process');
    assert.equal(bookResOm.language, 'om');
  });

  test('Blocks restricted admin operations and out-of-scope coding queries', async () => {
    const adminBlocked = await aiService.askAssistant('delete route now');
    assert.equal(adminBlocked.source, 'ethiotrip_passenger_scope_guard');

    const codingBlocked = await aiService.askAssistant('write a python script for me');
    assert.equal(codingBlocked.source, 'ethiotrip_scope_guard');
  });
});

describe('Seat Hold Timing (15-min standard & 1-min within 10-min departure cutoff)', () => {
  test('Grants 15-minute hold when departure is well ahead (> 25 min)', () => {
    const now = new Date('2026-12-20T08:00:00Z');
    const dep = new Date('2026-12-20T10:00:00Z');
    const res = computeBookingHoldExpiry(dep, now);
    assert.equal(res.expired, false);
    assert.equal(res.isNearDeparture, false);
    assert.equal(res.holdMinutes, 15);
    assert.equal(res.expiresAt.getTime() - now.getTime(), 15 * 60 * 1000);
  });

  test('Grants 1-minute hold when within 10 minutes of departure', () => {
    const now = new Date('2026-12-20T09:52:00Z');
    const dep = new Date('2026-12-20T10:00:00Z');
    const res = computeBookingHoldExpiry(dep, now);
    assert.equal(res.expired, false);
    assert.equal(res.isNearDeparture, true);
    assert.equal(res.holdMinutes, 1);
    assert.equal(res.expiresAt.getTime() - now.getTime(), 1 * 60 * 1000);
  });

  test('Caps 15-min hold at 1 minute after the 10-min cutoff when departure is 14 minutes away', () => {
    const now = new Date('2026-12-20T09:46:00Z');
    const dep = new Date('2026-12-20T10:00:00Z');
    const res = computeBookingHoldExpiry(dep, now);
    assert.equal(res.expired, false);
    assert.equal(res.isNearDeparture, false);
    // 10-min cutoff is at 09:50; +1 min = 09:51 -> 5 minutes from 09:46
    assert.equal(res.expiresAt.getTime(), new Date('2026-12-20T09:51:00Z').getTime());
  });

  test('Marks expired if departure has already passed', () => {
    const now = new Date('2026-12-20T10:05:00Z');
    const dep = new Date('2026-12-20T10:00:00Z');
    const res = computeBookingHoldExpiry(dep, now);
    assert.equal(res.expired, true);
  });
});

describe('Ethiopian Phone & Password Strength Validation', () => {
  test('Normalizes valid Ethiopian mobile numbers to +251 format', () => {
    assert.equal(normalizeEthiopianPhone('0911223344'), '+251911223344');
    assert.equal(normalizeEthiopianPhone('911223344'), '+251911223344');
    assert.equal(normalizeEthiopianPhone('+251711223344'), '+251711223344');
    assert.equal(normalizeEthiopianPhone('251911223344'), '+251911223344');
    assert.equal(normalizeEthiopianPhone('0811223344'), null);
    assert.equal(normalizeEthiopianPhone('12345'), null);
  });

  test('Enforces strong password rules (8+ chars, upper/lower, number, symbol)', () => {
    assert.ok(validatePasswordStrength('short') !== null);
    assert.ok(validatePasswordStrength('onlylowercase1!') !== null);
    assert.ok(validatePasswordStrength('NoNumberHere!') !== null);
    assert.ok(validatePasswordStrength('NoSymbolHere1') !== null);
    assert.equal(validatePasswordStrength('Ethio@2026'), null);
  });
});
