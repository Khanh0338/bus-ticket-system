// Trang chủ làm việc của từng vai trò (mỗi vai trò một không gian riêng, không dùng chung chức năng)
export const homeFor = (role) =>
  ({ STAFF: "/staff", ADMIN: "/operator/trips" }[role] || "/");
