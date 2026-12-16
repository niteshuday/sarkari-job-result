export const INDIAN_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export type IndianRegion = (typeof INDIAN_STATES_AND_UTS)[number];

export const REGIONS_PER_HOURLY_SEARCH = 3;

export function getHourlySearchRegions(now: Date = new Date()): IndianRegion[] {
  const hourIndex = Math.floor(now.getTime() / (60 * 60 * 1000));
  const firstRegionIndex =
    (((hourIndex * REGIONS_PER_HOURLY_SEARCH) % INDIAN_STATES_AND_UTS.length) +
      INDIAN_STATES_AND_UTS.length) %
    INDIAN_STATES_AND_UTS.length;

  return Array.from(
    { length: REGIONS_PER_HOURLY_SEARCH },
    (_, offset) =>
      INDIAN_STATES_AND_UTS[(firstRegionIndex + offset) % INDIAN_STATES_AND_UTS.length]
  );
}
