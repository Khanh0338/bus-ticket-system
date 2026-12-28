// Tạo bản copy của Booking Service dùng SQLite in-memory thay MySQL (chỉ để test logic nghiệp vụ).
const fs = require("fs");
const src = fs.readFileSync("../../services/booking-service/index.js", "utf8");
const start = src.indexOf("const sequelize = new Sequelize(");
const end = src.indexOf("});", start) + 3;
const out = src.slice(0, start) +
  'const sequelize = new Sequelize({ dialect: "sqlite", storage: ":memory:", logging: false });' + src.slice(end);
// Bản test nằm ở thư mục khác nên trỏ lại đường dẫn các module đi kèm
fs.writeFileSync("booking_under_test.js", out.replace(/require\("\.\/(lifecycle|extras|counter|ticket-mail)"\)/g, 'require("../../services/booking-service/$1")'));
console.log("đã tạo booking_under_test.js");
