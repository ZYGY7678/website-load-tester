import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';

const TARGET_URL = __ENV.TARGET_URL;
const VUS = parseInt(__ENV.VUS || '1000', 10);
const GH_TOKEN = __ENV.GH_TOKEN;
const GH_REPO = __ENV.GH_REPO;
const RAMP_UP = '10s';     // עלייה הדרגתית קבועה, לא לזנק ישר לכל העומס
const MAX_RUN = '5h40m';   // "אינסופי" לכל צורך מעשי - נעצר רק כשלוחצים עצור

export const options = {
  scenarios: {
    load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: RAMP_UP, target: VUS }, // עלייה הדרגתית
        { duration: MAX_RUN, target: VUS }, // עומס מלא, רץ עד שעוצרים ידנית
      ],
      exec: 'loadTest',
    },
    stopWatcher: {
      executor: 'constant-vus',
      vus: 1,
      duration: MAX_RUN,
      exec: 'watchStop',
    },
  },
  // לא מפילים את הריצה אם יש כשלים - רוצים לראות את התוצאה גם אם האתר קורס
  thresholds: {
    http_req_failed: ['rate<1.0'],
  },
};

export function loadTest() {
  const res = http.get(TARGET_URL);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(0.1);
}

// VU ייעודי שבודק כל כמה שניות אם התבקשה עצירה, ועוצר את הריצה בצורה מסודרת
// (כדי שהריצה תסתיים "בעצמה" ולא תיעצר ע"י GitHub, שמדלג על שלבי סיכום/העלאה).
// קוראים דרך ה-API של GitHub (לא raw.githubusercontent.com) כי ל-CDN של
// raw.githubusercontent.com יש קאש שמתעלם מפרמטרי query ומגיש תוכן ישן.
export function watchStop() {
  if (GH_TOKEN && GH_REPO) {
    try {
      const res = http.get(`https://api.github.com/repos/${GH_REPO}/contents/stop.flag?ref=main`, {
        headers: {
          'Authorization': 'Bearer ' + GH_TOKEN,
          'Accept': 'application/vnd.github.v3.raw',
        },
      });
      if (res.status === 200 && res.body.trim() === '1') {
        exec.test.abort('נעצר ע"י המשתמש');
      }
    } catch (e) {
      // תקלת רשת בבדיקת העצירה - מתעלמים וממשיכים
    }
  }
  sleep(3);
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
