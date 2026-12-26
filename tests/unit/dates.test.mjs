import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, toUtc, fromUtc, clock, length, dayName, range } from '../../js/schedule/dates.js';

test('days are added across months and leap years', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-01-01', -1), '2027-12-31');
  assert.equal(daysBetween('2027-04-02', '2027-04-08'), 6);
  assert.equal(daysBetween('2027-04-08', '2027-04-02'), -6);
});

test('a time in Tokyo is two hours earlier in Bangkok', () => {
  assert.deepEqual(fromUtc(toUtc('2027-04-02', 540, 'Asia/Tokyo'), 'Asia/Bangkok'), { date: '2027-04-02', mins: 420 });
  assert.deepEqual(fromUtc(toUtc('2027-04-02', 60, 'Asia/Tokyo'), 'Asia/Bangkok'), { date: '2027-04-01', mins: 1380 });
});

test('clocks going forward in London', () => {
  assert.equal(fromUtc(toUtc('2027-03-28', 30, 'Europe/London') + 60, 'Europe/London').mins, 150);
  assert.equal(fromUtc(toUtc('2027-03-28', 90, 'Europe/London'), 'Europe/London').mins, 150, '01:30 does not exist that night');
});

test('clocks going back in London: 01:30 happens twice, the first is used', () => {
  assert.equal(toUtc('2027-10-31', 90, 'Europe/London'), toUtc('2027-10-31', 30, 'UTC'));
  assert.equal(toUtc('2027-10-31', 180, 'Europe/London'), toUtc('2027-10-31', 180, 'UTC'));
});

test('the same in New York, west of Greenwich', () => {
  assert.equal(fromUtc(toUtc('2027-03-14', 150, 'America/New_York'), 'America/New_York').mins, 210);
  assert.equal(toUtc('2027-11-07', 90, 'America/New_York'), toUtc('2027-11-07', 330, 'UTC'));
});

test('an unknown time zone is treated as UTC instead of failing', () => {
  assert.equal(toUtc('2027-04-02', 540, 'Mars/Base'), toUtc('2027-04-02', 540, 'UTC'));
});

test('minutes past midnight are allowed', () => {
  assert.deepEqual(fromUtc(toUtc('2027-04-02', 1500, 'Asia/Tokyo'), 'Asia/Tokyo'), { date: '2027-04-03', mins: 60 });
});

test('wording', () => {
  assert.equal(clock(540), '09:00');
  assert.equal(clock(1500), '01:00');
  assert.equal(length(45), '45 min');
  assert.equal(length(60), '1 h');
  assert.equal(length(90), '1 h 30 min');
  assert.equal(length(0), '0 min');
  assert.equal(dayName('2027-04-02'), 'Fri 2 Apr');
  assert.equal(range('2027-04-02', '2027-04-08'), '2 – 8 Apr');
  assert.equal(range('2027-04-02', '2027-04-02'), '2 Apr');
  assert.equal(range('2027-03-30', '2027-04-02'), '30 Mar – 2 Apr');
  assert.equal(range('2027-12-30', '2028-01-02'), '30 Dec 2027 – 2 Jan 2028');
});
