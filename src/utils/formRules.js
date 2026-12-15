/**
 * Quy tắc kiểm tra dữ liệu và định dạng số tiền dùng chung cho các Form trong hệ thống.
 */

export const VN_PHONE_REGEX = /^0[35789]\d{8}$/;
export const VN_PHONE_RULE = {
  pattern: VN_PHONE_REGEX,
  message: 'Số điện thoại Việt Nam gồm 10 chữ số (đầu 03, 05, 07, 08, 09)!',
};

export const CCCD_REGEX = /^\d{12}$/;
export const CCCD_RULE = {
  pattern: CCCD_REGEX,
  message: 'Số CCCD phải gồm đúng 12 chữ số!',
};

export const DOB_REGEX = /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/;
export const DOB_RULE = {
  pattern: DOB_REGEX,
  message: 'Ngày sinh phải theo định dạng DD/MM/YYYY!',
};

export const vndFormatter = (val) =>
  val === undefined || val === null || val === '' ? '' : `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const vndParser = (val) =>
  val ? String(val).replace(/\./g, '').replace(/[^\d]/g, '') : '';

/** Tự động chèn dấu `/` theo định dạng DD/MM/YYYY khi nhập ngày sinh. */
export const formatDobInput = (val) => {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};
