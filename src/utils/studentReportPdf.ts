import { jsPDF } from "jspdf";
import type { ExamAttempt, SentStudentReport, UserProfile } from "../types";
import { formatLastLoginDetails, formatLastSeenLabel } from "./studentPresence";

export interface StudentReportRow {
  sequenceLabel: string;
  examTitle: string;
  category: string;
  dateLabel: string;
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
}

export interface StudentPerformanceReport {
  student: UserProfile;
  cleanIdentifier: string;
  rows: StudentReportRow[];
  totalObtained: number;
  totalPossible: number;
  overallPercentage: number;
  passedCount: number;
  activityStatus: string;
  lastLoginLabel: string;
  generatedAtLabel: string;
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "Student";
}

function formatCleanIdentifier(email: string): string {
  return email.replace(/@learners\.maranatha\.local$/i, "");
}

export function buildStudentPerformanceReport(
  student: UserProfile,
  allAttempts: ExamAttempt[],
  nowMs: number = Date.now()
): StudentPerformanceReport {
  // Strictly isolate results belonging only to this student
  const ownAttempts = allAttempts
    .filter((a) => a.studentUid === student.uid)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  let totalObtained = 0;
  let totalPossible = 0;
  let passedCount = 0;

  const rows: StudentReportRow[] = ownAttempts.map((attempt, idx) => {
    const score = Number(attempt.score) || 0;
    const totalMarks = Number(attempt.totalMarks) || 0;
    const percentage =
      typeof attempt.percentage === "number"
        ? attempt.percentage
        : totalMarks > 0
        ? Math.round((score / totalMarks) * 100)
        : 0;
    totalObtained += score;
    totalPossible += totalMarks;
    if (attempt.passed) passedCount += 1;

    return {
      sequenceLabel: `Test ${idx + 1}`,
      examTitle: attempt.examTitle || `Test ${idx + 1}`,
      category: attempt.examCategory || "Driving Theory",
      dateLabel: new Date(attempt.createdAt).toLocaleDateString("en-BW", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      score,
      totalMarks,
      percentage,
      passed: Boolean(attempt.passed),
    };
  });

  const overallPercentage =
    totalPossible > 0 ? Math.round((totalObtained / totalPossible) * 100) : 0;

  return {
    student,
    cleanIdentifier: formatCleanIdentifier(student.email),
    rows,
    totalObtained,
    totalPossible,
    overallPercentage,
    passedCount,
    activityStatus: formatLastSeenLabel(student, nowMs),
    lastLoginLabel: formatLastLoginDetails(student),
    generatedAtLabel: new Date(nowMs).toLocaleString("en-BW", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

function drawFooter(doc: jsPDF, pageWidth: number, pageHeight: number, studentName: string) {
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Maranatha Academy Driving Theory (Botswana) | Private Report: ${studentName}`,
    14,
    pageHeight - 10.5
  );
  doc.text("Confidential Student Academic Record", pageWidth - 14, pageHeight - 10.5, {
    align: "right",
  });
}

function renderStudentSectionToPdf(doc: jsPDF, report: StudentPerformanceReport) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Top Header Banner
  doc.setFillColor(9, 22, 40);
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setFillColor(37, 175, 210);
  doc.rect(0, 34, pageWidth, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(233, 243, 251);
  doc.text("MARANATHA ACADEMY DRIVING THEORY", marginX, 14.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(156, 180, 203);
  doc.text("Individual Student Performance Report - Botswana", marginX, 22.5);

  doc.setFontSize(8.5);
  doc.text(`Generated: ${report.generatedAtLabel}`, pageWidth - marginX, 22.5, {
    align: "right",
  });

  // Student Summary Box
  let y = 44;
  doc.setFillColor(246, 249, 253);
  doc.setDrawColor(201, 215, 230);
  doc.setLineWidth(0.4);
  doc.roundedRect(marginX, y, contentWidth, 31, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(12, 27, 46);
  doc.text(`Student Name: ${report.student.displayName}`, marginX + 5, y + 8.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Account: ${report.cleanIdentifier}`, marginX + 5, y + 15.5);
  doc.text(
    `Target Licence: ${report.student.targetLicenceClass || "Class B (Light Motor Vehicle)"}`,
    marginX + 5,
    y + 21.5
  );
  doc.text(
    `Login Activity: ${report.activityStatus} | Last Login: ${report.lastLoginLabel}`,
    marginX + 5,
    y + 27.5
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(19, 39, 65);
  doc.text(`Completed Tests: ${report.rows.length}`, pageWidth - marginX - 5, y + 8.5, {
    align: "right",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(
    report.student.blocked ? 185 : 20,
    report.student.blocked ? 28 : 122,
    report.student.blocked ? 28 : 67
  );
  doc.text(
    `Account Status: ${report.student.blocked ? "Blocked" : "Active"}`,
    pageWidth - marginX - 5,
    y + 15.5,
    { align: "right" }
  );

  y += 40;

  // Section Heading
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(12, 27, 46);
  doc.text("Completed Tests & Examination Results", marginX, y);
  y += 4.5;

  const drawTableHeader = (startY: number): number => {
    doc.setFillColor(19, 39, 65);
    doc.rect(marginX, startY, contentWidth, 9, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(233, 243, 251);
    doc.text("Test", marginX + 3, startY + 6);
    doc.text("Examination / Topic", marginX + 22, startY + 6);
    doc.text("Date", marginX + 114, startY + 6);
    doc.text("Marks", marginX + 148, startY + 6, { align: "right" });
    doc.text("Score", marginX + 164, startY + 6, { align: "right" });
    doc.text("Outcome", pageWidth - marginX - 3, startY + 6, { align: "right" });
    return startY + 9;
  };

  if (report.rows.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, 18, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "No tests or examinations have been completed by this student yet.",
      marginX + 5,
      y + 11
    );
    y += 26;
  } else {
    y = drawTableHeader(y);

    report.rows.forEach((row, index) => {
      const titleLines = doc.splitTextToSize(row.examTitle, 86) as string[];
      const rowHeight = Math.max(9.5, titleLines.length * 4.6 + 4.5);

      if (y + rowHeight > pageHeight - 44) {
        drawFooter(doc, pageWidth, pageHeight, report.student.displayName);
        doc.addPage();
        y = 18;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(12, 27, 46);
        doc.text(
          `${report.student.displayName} - Results (Continued)`,
          marginX,
          y
        );
        y += 5;
        y = drawTableHeader(y);
      }

      if (index % 2 === 0) {
        doc.setFillColor(255, 255, 255);
      } else {
        doc.setFillColor(244, 248, 252);
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentWidth, rowHeight, "FD");

      const textBaseline = y + 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(19, 39, 65);
      doc.text(row.sequenceLabel, marginX + 3, textBaseline);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(15, 23, 42);
      doc.text(titleLines, marginX + 22, textBaseline);

      doc.setTextColor(71, 85, 105);
      doc.text(row.dateLabel, marginX + 114, textBaseline);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`${row.score}/${row.totalMarks}`, marginX + 148, textBaseline, {
        align: "right",
      });
      doc.text(`${row.percentage}%`, marginX + 164, textBaseline, {
        align: "right",
      });

      if (row.passed) {
        doc.setTextColor(20, 122, 67);
      } else {
        doc.setTextColor(185, 28, 28);
      }
      doc.text(
        row.passed ? "Passed" : "Needs Practice",
        pageWidth - marginX - 3,
        textBaseline,
        { align: "right" }
      );

      y += rowHeight;
    });

    y += 8;
  }

  // Overall Performance Summary Box
  if (y + 28 > pageHeight - 22) {
    drawFooter(doc, pageWidth, pageHeight, report.student.displayName);
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(19, 39, 65);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, "F");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(156, 180, 203);
  doc.text("OVERALL PERFORMANCE", marginX + 6, y + 8.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(233, 243, 251);
  doc.text(
    `Overall Performance: ${report.totalObtained}/${report.totalPossible} (${report.overallPercentage}%)`,
    marginX + 6,
    y + 17.5
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(109, 225, 139);
  doc.text(
    `${report.passedCount}/${report.rows.length} Passed`,
    pageWidth - marginX - 6,
    y + 14.5,
    { align: "right" }
  );

  drawFooter(doc, pageWidth, pageHeight, report.student.displayName);
}

export function createStudentsPerformancePdf(
  reports: StudentPerformanceReport[]
): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  reports.forEach((report, idx) => {
    if (idx > 0) {
      doc.addPage();
    }
    renderStudentSectionToPdf(doc, report);
  });

  return doc;
}

export function downloadStudentReportPdf(
  student: UserProfile,
  allAttempts: ExamAttempt[]
): { filename: string; report: StudentPerformanceReport } {
  const report = buildStudentPerformanceReport(student, allAttempts);
  const doc = createStudentsPerformancePdf([report]);
  const filename = `Maranatha_Report_${sanitizeFileSlug(student.displayName)}.pdf`;
  doc.save(filename);
  return { filename, report };
}

export function downloadPdfFromSentReport(sent: SentStudentReport): string {
  const pseudoStudent: UserProfile = {
    uid: sent.studentUid,
    email: sent.studentEmail,
    displayName: sent.studentName,
    role: "student",
    blocked: false,
    createdAt: sent.createdAt,
    updatedAt: sent.createdAt,
  };
  const report: StudentPerformanceReport = {
    student: pseudoStudent,
    cleanIdentifier: formatCleanIdentifier(sent.studentEmail),
    rows: sent.rows,
    totalObtained: sent.totalObtained,
    totalPossible: sent.totalPossible,
    overallPercentage: sent.overallPercentage,
    passedCount: sent.passedCount,
    activityStatus: "Official Report",
    lastLoginLabel: `Issued by ${sent.sentByName}`,
    generatedAtLabel: new Date(sent.createdAt).toLocaleString("en-BW", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
  const doc = createStudentsPerformancePdf([report]);
  const filename = `Maranatha_Report_${sanitizeFileSlug(sent.studentName)}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadAllStudentsReportPdf(
  students: UserProfile[],
  allAttempts: ExamAttempt[]
): { filename: string; count: number } {
  const targetStudents = students.filter((s) => s.role !== "admin");
  const reports = targetStudents.map((s) => buildStudentPerformanceReport(s, allAttempts));
  const doc = createStudentsPerformancePdf(reports);
  const filename = `Maranatha_All_Students_Reports_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return { filename, count: reports.length };
}

export function buildWhatsAppSummaryText(report: StudentPerformanceReport): string {
  const lines: string[] = [
    "*Maranatha Academy Driving Theory - Performance Report*",
    `Student Name: ${report.student.displayName}`,
    "",
  ];

  if (report.rows.length === 0) {
    lines.push("No completed tests recorded yet.");
  } else {
    report.rows.forEach((r) => {
      lines.push(
        `${r.sequenceLabel} (${r.examTitle}): ${r.score}/${r.totalMarks} (${r.percentage}%)`
      );
    });
    lines.push("");
    lines.push(
      `*Overall Performance: ${report.totalObtained}/${report.totalPossible} (${report.overallPercentage}%)*`
    );
  }

  return lines.join("\n");
}

export async function shareStudentReportOnWhatsApp(
  student: UserProfile,
  allAttempts: ExamAttempt[]
): Promise<{
  method: "native_share" | "whatsapp_link";
  filename: string;
  whatsappUrl: string;
  summaryText: string;
}> {
  const report = buildStudentPerformanceReport(student, allAttempts);
  const doc = createStudentsPerformancePdf([report]);
  const filename = `Maranatha_Report_${sanitizeFileSlug(student.displayName)}.pdf`;
  const summaryText = buildWhatsAppSummaryText(report);
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;

  const pdfBlob = doc.output("blob");
  const pdfFile = new File([pdfBlob], filename, { type: "application/pdf" });

  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (
    nav &&
    typeof nav.share === "function" &&
    typeof nav.canShare === "function" &&
    nav.canShare({ files: [pdfFile] })
  ) {
    try {
      await nav.share({
        title: `${student.displayName} - Performance Report`,
        text: summaryText,
        files: [pdfFile],
      });
      return {
        method: "native_share",
        filename,
        whatsappUrl,
        summaryText,
      };
    } catch (err) {
      // If user dismissed the share sheet, still return gracefully without error; otherwise fall back to PDF download + WhatsApp link
      if (err instanceof Error && err.name === "AbortError") {
        return {
          method: "native_share",
          filename,
          whatsappUrl,
          summaryText,
        };
      }
    }
  }

  // Fallback for laptop/desktop browsers: download PDF directly so admin can attach it in WhatsApp Web/Desktop
  doc.save(filename);
  return {
    method: "whatsapp_link",
    filename,
    whatsappUrl,
    summaryText,
  };
}
