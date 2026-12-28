// So khớp địa danh không phân biệt dấu, hoa thường
const norm = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[\s.]/g, "");
export const match = (value, needle) => norm(value).includes(norm(needle));
