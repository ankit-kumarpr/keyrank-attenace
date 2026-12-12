const nodemailer = require("nodemailer");

const escapeHtml = (value) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

const crmLink = () => (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");

const smtpUser = () => String(process.env.SMTP_USER || "").trim();
const smtpPass = () => String(process.env.SMTP_PASS || "").replace(/\s/g, "");

const missingSmtp = () => {
    const missing = [];
    if (!String(process.env.SMTP_HOST || "").trim()) missing.push("SMTP_HOST");
    if (!smtpUser()) missing.push("SMTP_USER");
    if (!smtpPass()) missing.push("SMTP_PASS");
    return missing;
};

const createTransport = () => {
    const port = Number(process.env.SMTP_PORT) || 587;
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        // Render free plans often stall on outbound SMTP; fail fast instead of hanging employee create
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
        auth: {
            user: smtpUser(),
            pass: smtpPass(),
        },
    });
};

const sendEmployeeWelcome = async ({ name, email, employeeId, phone }) => {
    const missing = missingSmtp();
    if (missing.length) {
        return { sent: false, reason: `SMTP is not configured (${missing.join(", ")} missing). Restart the server after saving .env` };
    }

    const link = crmLink();
    const transporter = createTransport();

    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safeEmployeeId = escapeHtml(employeeId);
    const safePhone = escapeHtml(phone);
    const safeLink = escapeHtml(link);

    await transporter.sendMail({
        from: process.env.MAIL_FROM || smtpUser(),
        to: email,
        subject: "Welcome — your login details",
        text: [
            `Hi ${name},`,
            "",
            "Welcome. Your employee account is ready.",
            "",
            `Open the app: ${link}`,
            "",
            `Employee ID: ${employeeId}`,
            `Login email: ${email}`,
            `Password: ${phone} (your phone number)`,
            "",
            "You can login with employee ID or email. You will be asked to set your own password at first login.",
        ].join("\n"),
        html: `
            <p>Hi ${safeName},</p>
            <p>Welcome. Your employee account is ready.</p>
            <p><a href="${safeLink}">Open the app</a></p>
            <p><strong>Employee ID:</strong> ${safeEmployeeId}<br/>
            <strong>Login email:</strong> ${safeEmail}<br/>
            <strong>Password:</strong> ${safePhone} (your phone number)</p>
            <p>You can login with employee ID or email. You will be asked to set your own password at first login.</p>
        `,
    });

    return { sent: true };
};

module.exports = { sendEmployeeWelcome };
