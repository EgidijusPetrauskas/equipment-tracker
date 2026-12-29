import { loadReportData } from "@/app/reports/data";
import { buildReportWorkbookBuffer } from "@/app/reports/excel";
import {
  exportFileName,
  parseReportQuery,
  ReportQueryError,
  reportQueryFromSearchParams,
} from "@/app/reports/params";
import { isAuthError } from "@/lib/auth-errors";
import { hasPermission } from "@/lib/permissions";
import { requireUserFromHeaders } from "@/lib/session";

export async function GET(request: Request) {
  try {
    const user = await requireUserFromHeaders(request.headers);
    if (!hasPermission(user.role, "reports.export")) {
      return Response.json(
        { error: "You do not have access to this action." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const url = new URL(request.url);
    const query = parseReportQuery(reportQueryFromSearchParams(url.searchParams));
    const data = await loadReportData(query);
    const buffer = await buildReportWorkbookBuffer({
      query,
      locations: data.locations,
      movements: data.movements,
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${exportFileName(query)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof ReportQueryError) {
      return Response.json(
        { error: error.message },
        { status: 400, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (isAuthError(error)) {
      const status = error.code === "FORBIDDEN" ? 403 : 401;
      return Response.json(
        { error: error.message },
        { status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error(error);
    return Response.json(
      { error: "The Excel file could not be created." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
