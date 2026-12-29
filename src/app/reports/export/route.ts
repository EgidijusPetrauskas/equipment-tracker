import { iterateReportMovements, loadReportPlacements } from "@/app/reports/data";
import {
  createReportWorkbookFile,
  openReportWorkbookFile,
  removeReportWorkbookFile,
} from "@/app/reports/excel";
import {
  exportFileName,
  parseReportQuery,
  ReportQueryError,
  reportQueryFromSearchParams,
} from "@/app/reports/params";
import { errorText } from "@/i18n/errors";
import { getI18n } from "@/i18n/server";
import { isAuthError } from "@/lib/auth-errors";
import { hasPermission } from "@/lib/permissions";
import { requireUserFromHeaders } from "@/lib/session";
import { headers } from "next/headers";
import { Readable } from "node:stream";

export async function GET(request: Request) {
  // headers() is a request-time API. The production build then leaves this
  // download for a real request instead of interrupting prerender on request.headers.
  const requestHeaders = await headers();
  const i18n = await getI18n();
  let filePath: string | null = null;
  try {
    const user = await requireUserFromHeaders(requestHeaders);
    if (!hasPermission(user.role, "reports.export")) {
      return Response.json(
        { error: i18n.t.errors.noAccess },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const url = new URL(request.url);
    const query = parseReportQuery(reportQueryFromSearchParams(url.searchParams));
    const [equipment, employees] = await Promise.all([
      loadReportPlacements("equipment", query),
      loadReportPlacements("employee", query),
    ]);
    filePath = await createReportWorkbookFile({
      i18n,
      query,
      equipment,
      employees,
      movements: iterateReportMovements(query),
    });

    const stream = openReportWorkbookFile(filePath);
    const cleanup = () => {
      if (filePath) {
        const path = filePath;
        filePath = null;
        void removeReportWorkbookFile(path);
      }
    };
    stream.on("close", cleanup);
    stream.on("error", cleanup);

    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${exportFileName(i18n.t, query)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (filePath) {
      await removeReportWorkbookFile(filePath);
    }
    if (error instanceof ReportQueryError) {
      return Response.json(
        { error: errorText(i18n, error) },
        { status: 400, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (isAuthError(error)) {
      const status = error.code === "FORBIDDEN" ? 403 : 401;
      return Response.json(
        { error: errorText(i18n, error) },
        { status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error(error);
    return Response.json(
      { error: i18n.t.errors.excelFailed },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
