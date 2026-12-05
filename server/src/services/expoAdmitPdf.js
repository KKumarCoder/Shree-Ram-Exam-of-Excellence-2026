import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { studentPhoto } from "./media.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serverTemplatePath = path.resolve(
  __dirname,
  "../assets/expo-admit-template.png"
);
const clientTemplatePath = path.resolve(
  __dirname,
  "../../../client/public/images/expo-admit-template.png"
);

export function getExpoAdmitTemplatePath() {
  if (fs.existsSync(serverTemplatePath)) return serverTemplatePath;
  if (fs.existsSync(clientTemplatePath)) return clientTemplatePath;
  throw new Error("Expo Admit Card template image not found.");
}

/**
 * Fits single-line or bounded text neatly inside a target width/height box.
 */
function drawFittedText(
  doc,
  value,
  x,
  y,
  maxWidth,
  baseSize = 15,
  { color = "#0B2E52", font = "Helvetica-Bold", minSize = 9.5, maxLines = 1 } = {}
) {
  const clean = String(value ?? "").trim() || "-";
  let size = baseSize;
  doc.font(font).fontSize(size);

  if (maxLines === 1) {
    while (doc.widthOfString(clean) > maxWidth && size > minSize) {
      size -= 0.5;
      doc.fontSize(size);
    }
    const yOffset = (baseSize - size) * 0.45;
    doc.fillColor(color).text(clean, x, y + yOffset, {
      width: maxWidth,
      lineBreak: false,
      ellipsis: true,
    });
  } else {
    const maxHeight = baseSize * 1.25 * maxLines;
    while (
      doc.heightOfString(clean, { width: maxWidth, lineGap: 1 }) > maxHeight &&
      size > minSize
    ) {
      size -= 0.5;
      doc.fontSize(size);
    }
    const blockH = doc.heightOfString(clean, { width: maxWidth, lineGap: 1 });
    const yOffset = Math.max(-4, (baseSize - blockH) * 0.35);
    doc.fillColor(color).text(clean, x, y + yOffset, {
      width: maxWidth,
      lineGap: 1,
      ellipsis: true,
    });
  }
}

/**
 * Builds the official Shree Expo 2027 Admit Card PDF matching the branded
 * Shree Ram Public School × ANVAYROBO visual card template (1024 × 682).
 */
export async function buildExpoAdmitCardDoc(expoReg) {
  const [templatePath, photoBuffer] = await Promise.all([
    Promise.resolve(getExpoAdmitTemplatePath()),
    studentPhoto(expoReg).catch(() => null),
  ]);

  const verifyHost =
    process.env.PUBLIC_BASE_URL &&
    !process.env.PUBLIC_BASE_URL.includes("localhost")
      ? process.env.PUBLIC_BASE_URL.replace(/\/+$/, "")
      : "https://shreeolympiad.srpskanhra.com";

  const passRef = expoReg.registrationNumber || String(expoReg._id || "");
  const qrUrl = expoReg.admitToken
    ? `${verifyHost}/api/verify/${encodeURIComponent(expoReg.admitToken)}`
    : `${verifyHost}/shreeexpolive?pass=${encodeURIComponent(passRef)}`;

  const qrBuffer = await QRCode.toBuffer(qrUrl, {
    width: 360,
    margin: 1,
    color: {
      dark: "#08284E",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });

  const doc = new PDFDocument({
    size: [1024, 682],
    margin: 0,
    info: {
      Title: `SHREE EXPO 2027 Admit Card - ${expoReg.registrationNumber || expoReg.studentName || ""}`,
      Author: "Shree Ram Public School",
      Subject: "Shree Expo 2027 Admit Card",
    },
  });

  // 1. Exact 1024 × 682 background template artwork
  doc.image(templatePath, 0, 0, { width: 1024, height: 682 });

  // 1b. Actual Student Passport-Size Photo inside rounded photo frame (if uploaded)
  if (photoBuffer) {
    doc.save();
    doc.roundedRect(42, 248, 188, 197, 8).clip();
    doc.image(photoBuffer, 42, 248, {
      cover: [188, 197],
      align: "center",
      valign: "center",
    });
    doc.restore();
  }

  const navy = "#0B2E52";
  const valueX = 488;
  const valueWidth = 196;

  // Row 1: Student Name (label already printed on template)
  drawFittedText(
    doc,
    String(expoReg.studentName || "STUDENT").toUpperCase(),
    valueX,
    257,
    valueWidth,
    15,
    { color: navy, font: "Helvetica-Bold" }
  );

  // Row 2: Class (include gender subtly)
  const classDisplay = expoReg.gender
    ? `${expoReg.studentClass || "-"} (${expoReg.gender})`
    : expoReg.studentClass || "-";
  drawFittedText(doc, classDisplay, valueX, 308, valueWidth, 14.5, {
    color: navy,
    font: "Helvetica-Bold",
  });

  // Row 3: Father's Name (custom label + value aligned cleanly with colon)
  drawFittedText(doc, "Father's Name", 335, 359, 128, 14.5, {
    color: navy,
    font: "Helvetica-Bold",
  });
  drawFittedText(
    doc,
    String(expoReg.fatherName || "-").toUpperCase(),
    valueX,
    359,
    valueWidth,
    14.5,
    { color: navy, font: "Helvetica-Bold" }
  );

  // Row 4: Registration No. + compact Paid Mode pill (CASH / ONLINE)
  const regNoText = expoReg.registrationNumber || "CONFIRMED";
  const isCash =
    expoReg.paymentMode === "cash" || expoReg.paymentMode === "admin_manual";
  const modeText = isCash ? "PAID · CASH" : "PAID · ONLINE";

  drawFittedText(doc, regNoText, valueX, 409, 122, 14.5, {
    color: "#063668",
    font: "Helvetica-Bold",
  });

  // Compact green verified pill on right edge of Row 4
  doc.save();
  doc.roundedRect(610, 407, 74, 19, 9.5).fill("#DCFCE7");
  doc
    .roundedRect(610, 407, 74, 19, 9.5)
    .lineWidth(0.75)
    .strokeColor("#16A34A")
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(7.5)
    .fillColor("#15803D")
    .text(modeText, 610, 412.5, {
      width: 74,
      align: "center",
      lineBreak: false,
    });
  doc.restore();

  // Row 5: Address & Mobile (Home icon fits residential address & contact)
  drawFittedText(doc, "Address / Mob.", 335, 459, 128, 14.2, {
    color: navy,
    font: "Helvetica-Bold",
  });
  const addrParts = [
    expoReg.address ? String(expoReg.address).toUpperCase() : "",
    expoReg.phone ? `+91 ${expoReg.phone}` : "",
  ].filter(Boolean);
  drawFittedText(
    doc,
    addrParts.join(" · "),
    valueX,
    458,
    valueWidth,
    12.5,
    {
      color: navy,
      font: "Helvetica-Bold",
      minSize: 8.5,
      maxLines: 2,
    }
  );

  // 2. Dynamic Verification QR Code inside template's QR card
  doc.image(qrBuffer, 720, 259, { width: 120, height: 120 });

  // 3. Reporting Time consistent with portal & WhatsApp template
  drawFittedText(doc, "8:00 AM Onwards", 730, 553, 155, 14.5, {
    color: navy,
    font: "Helvetica-Bold",
  });

  return doc;
}

export async function expoAdmitPdf(res, expoReg) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${expoReg.registrationNumber || "expo-admit-card"}.pdf"`
  );
  res.setHeader("Cache-Control", "private, no-store");
  const doc = await buildExpoAdmitCardDoc(expoReg);
  doc.pipe(res);
  doc.end();
}

export async function generateExpoAdmitCardPdfBuffer(expoReg) {
  const doc = await buildExpoAdmitCardDoc(expoReg);
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}
