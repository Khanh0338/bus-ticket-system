const express = require("express");
const nodemailer = require("nodemailer");

const app = express();
app.use(express.json({ limit: "1mb" }));

// Notification Service KHÔNG có database (đúng nguyên tắc Service Statelessness
// đã nêu trong thiết kế) - không lưu trạng thái, chỉ nhận yêu cầu và gửi đi ngay,
// giải phóng tài nguyên sau khi xử lý xong mỗi request. Đây cũng là lý do dịch vụ
// này dễ nhân bản (scale-out) khi tải tăng, vì không có state cần đồng bộ giữa
// các instance.

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function isValidEmail(email) {
  return typeof email === "string" && /\S+@\S+\.\S+/.test(email);
}

// POST /notifications/send (gọi nội bộ bởi Booking Service sau khi xuất vé thành công)
// body: { channel: "EMAIL" | "SMS", to, subject?, message }
// Cấu hình SMTP qua biến môi trường (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM). Không cấu hình thì chỉ ghi log (chế độ demo).
const transporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    })
  : null;

app.post("/notifications/send", async (req, res) => {
  const { channel, to, subject, message, html, attachments } = req.body;

  if (!channel || !to || !message) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu channel, to hoặc message");
  }
  if (!["EMAIL", "SMS"].includes(channel)) {
    return errorResponse(res, 400, "INVALID_CHANNEL", "channel chỉ hỗ trợ EMAIL hoặc SMS");
  }
  if (channel === "EMAIL" && !isValidEmail(to)) {
    return errorResponse(res, 400, "INVALID_RECIPIENT", "Địa chỉ email không hợp lệ");
  }

  const notificationId = "NOTI-" + Date.now();
  console.log(`[Notification] channel=${channel} to=${to} subject=${subject || "(no subject)"}`);

  let delivered = false;
  if (channel === "EMAIL" && transporter) {
    try {
      await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject: subject || "Thông báo từ Nhà xe Quốc Khánh", text: message, html,
        // chỉ nhận ảnh gửi kèm dạng base64, không cho trỏ tới file hay địa chỉ bên ngoài
        attachments: (Array.isArray(attachments) ? attachments : []).map((a) => ({ filename: a.filename, content: a.content, encoding: "base64", cid: a.cid })) });
      delivered = true;
    } catch (err) {
      console.error("[Notification] Gửi email thất bại:", err.message);
      return errorResponse(res, 502, "SMTP_FAILED", "Không gửi được email: " + err.message);
    }
  } else {
    console.log(`[Notification] (chưa cấu hình SMTP, chỉ ghi log) message="${message}"`);
    await new Promise((resolve) => setTimeout(resolve, 100)); // trễ giả lập
  }

  res.status(202).json({
    data: { notificationId, channel, to, status: delivered ? "SENT" : "LOGGED_ONLY", sentAt: new Date().toISOString() }
  });
});

const PORT = process.env.PORT || 4006;
app.listen(PORT, () => console.log(`Notification Service running on port ${PORT}`));
