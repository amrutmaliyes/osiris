// One date format everywhere, the same as the admin portal, whatever region the device is set to.
const pad = (n: number) => String(n).padStart(2, '0');

/** DD-MM-YYYY */
export const formatDate = (value: string | number | Date): string => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
};

/** DD-MM-YYYY, h:mm AM/PM */
export const formatDateTime = (value: string | number | Date): string => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${formatDate(d)}, ${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
