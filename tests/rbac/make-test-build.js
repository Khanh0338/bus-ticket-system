// Tạo bản copy User/Ticket Service dùng SQLite in-memory (chỉ để test logic, không cần MySQL).
const fs = require("fs");
for (const [out, svc] of [["user_t.js", "user-service"], ["ticket_t.js", "ticket-service"]]) {
  let s = fs.readFileSync(`../../services/${svc}/index.js`, "utf8");
  s = s.replace(/const sequelize = new Sequelize\([\s\S]*?\}\s*,?\s*\);/, 'const sequelize = new Sequelize({ dialect: "sqlite", storage: ":memory:", logging: false });');
  fs.writeFileSync(out, s);
}
console.log("đã tạo user_t.js, ticket_t.js");
