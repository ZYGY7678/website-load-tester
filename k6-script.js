import http from 'k6/http';
import { check, sleep } from 'k6';

const TARGET_URL = __ENV.TARGET_URL;
const VUS = parseInt(__ENV.VUS || '1000', 10);
const RAMP_UP = '10s';     // עלייה הדרגתית קבועה, לא לזנק ישר לכל העומס
const MAX_RUN = '5h40m';   // "אינסופי" לכל צורך מעשי - נעצר רק כשלוחצים עצור

export const options = {
  stages: [
    { duration: RAMP_UP, target: VUS }, // עלייה הדרגתית
    { duration: MAX_RUN, target: VUS }, // עומס מלא, רץ עד שעוצרים ידנית
  ],
  // לא מפילים את הריצה אם יש כשלים - רוצים לראות את התוצאה גם אם האתר קורס
  thresholds: {
    http_req_failed: ['rate<1.0'],
  },
};

export default function () {
  const res = http.get(TARGET_URL);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(0.1);
}

export function handleSummary(data) {
  const m = data.metrics;
  const summary = `
כתובת שנבדקה: ${TARGET_URL}
מספר גולשים מקביליים (יעד): ${VUS}

סה"כ בקשות שנשלחו: ${m.http_reqs ? m.http_reqs.values.count : 'N/A'}
בקשות לשנייה (ממוצע): ${m.http_reqs ? m.http_reqs.values.rate.toFixed(2) : 'N/A'}
זמן תגובה ממוצע: ${m.http_req_duration ? m.http_req_duration.values.avg.toFixed(2) : 'N/A'} ms
זמן תגובה p95: ${m.http_req_duration ? m.http_req_duration.values['p(95)'].toFixed(2) : 'N/A'} ms
זמן תגובה מקסימלי: ${m.http_req_duration ? m.http_req_duration.values.max.toFixed(2) : 'N/A'} ms
אחוז בקשות שנכשלו: ${m.http_req_failed ? (m.http_req_failed.values.rate * 100).toFixed(2) : 'N/A'}%
`;
  return {
    'k6-summary.txt': summary,
    stdout: summary,
  };
}
