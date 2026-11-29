// Concept2 PM5 Bluetooth identifiers.
// Every PM5 UUID is the base CE06xxxx-43E5-11E4-916C-0800200C9A66 with xxxx filled in
// (source: Concept2 "PM CSAFE Communication Definition", Smart Bluetooth section, Table 14).
const uuid = (short: number) => `ce06${short.toString(16).padStart(4, '0')}-43e5-11e4-916c-0800200c9a66`;

// Note: the discovery service 0x0000 is not listed in Table 14 (rev 0.34), but PM5s advertise it;
// we also filter on the name prefix "PM5" (the device name is "PM5 <serial number>").
export const PM5 = {
  DISCOVERY_SERVICE: uuid(0x0000),
  DEVICE_INFO_SERVICE: uuid(0x0010),
  CONTROL_SERVICE: uuid(0x0020),
  ROWING_SERVICE: uuid(0x0030),

  GENERAL_STATUS: uuid(0x0031),
  ADDITIONAL_STATUS_1: uuid(0x0032),
  ADDITIONAL_STATUS_2: uuid(0x0033),
  SAMPLE_RATE: uuid(0x0034),
  STROKE_DATA: uuid(0x0035),
  ADDITIONAL_STROKE_DATA: uuid(0x0036),
  MULTIPLEXED: uuid(0x0080),
};

/** Value written to the sample-rate characteristic. */
export const SAMPLE_RATE = { '1000ms': 0, '500ms': 1, '250ms': 2, '100ms': 3 } as const;
export type SampleRateKey = keyof typeof SAMPLE_RATE;

/** Short name for a UUID (used in recordings and the debug overlay). */
export function shortName(u: string): string {
  const id = u.slice(4, 8);
  const names: Record<string, string> = {
    '0031': 'general', '0032': 'status1', '0033': 'status2', '0035': 'stroke', '0036': 'stroke2', '0080': 'mux',
  };
  return names[id] ?? id;
}
