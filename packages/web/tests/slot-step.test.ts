import { expect, test } from "bun:test";
import { buildSlots, type DayHours } from "../src/api/lib/time";

const hours: DayHours = {
  isOpen: true,
  openTime: "09:00",
  closeTime: "10:00",
  breakStart: null,
  breakEnd: null,
};
const options = {
  date: "2026-12-23", hours, busy: [], durationMin: 25, gapMin: 0, stepMin: 30,
  now: { date: "2026-12-22", minutes: 600 }, minLeadMin: 0,
};

test("grade individual governa os inícios sem alterar a duração", () => {
  expect(buildSlots({ ...options, hours: { ...hours, slotStepMin: 17 } })).toEqual(["09:00", "09:17", "09:34"]);
  expect(buildSlots({ ...options, hours: { ...hours, slotStepMin: 17 }, durationMin: 30 })).toEqual(["09:00", "09:17"]);
});

test("grade individual vazia usa a padrão; dia fechado continua sem vagas", () => {
  expect(buildSlots({ ...options, hours: { ...hours, slotStepMin: null } })).toEqual(["09:00", "09:30"]);
  expect(buildSlots({ ...options, hours: { ...hours, isOpen: false, slotStepMin: 17 } })).toEqual([]);
});
