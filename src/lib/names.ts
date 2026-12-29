/** "Kaveri Precision Castings Pvt Ltd" becomes "Kaveri Precision Castings", for lists and headings. */
export const shortName = (name: string) => name.replace(/,? (Pvt Ltd|Private Limited|Limited|LLP|Ltd|LLC|Inc)\.?$/i, "");
