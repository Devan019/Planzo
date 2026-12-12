import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const newBookings = new Counter("new_bookings_created");
const replayedBookings = new Counter("idempotent_replays");
const failedRequests = new Counter("failed_requests");

export const options = {
  scenarios: {
    // 5 simultaneous requests from the SAME user with the SAME idempotency-key
    concurrent_double_click: {
      executor: "shared-iterations",
      vus: 5,
      iterations: 5,
      maxDuration: "10s",
    },
  },
};

const EVENT_ID = "6b1b49f52f559096c99684ad";
const USER_A_COOKIE = "authjs.session-token=eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2Q0JDLUhTNTEyIiwia2lkIjoiLTFVWDl1NmNoVTVsWFFkN2ZtYkZjMC0yWHFxYmZXSjNibjdFNGQwUDdITGFCWlp1TFNEWGZCWkZnNjVmeHo1Uk1tTG14eEhvdG1yNDhySGdXbU9BRHcifQ..7AgWuHoEoEQXBNpCfK2w1A.m3C89rNUNKls1eMYnTwC3xvSDiQBbg0XSQNtaFw1GCLdb9GKmD5QKztYUNsr1RvVAPlb5cgFZQ1VQgk3JKZY6IZjL0rDcaYiqmKfu24-zq6N589jA3ozJjnEbvUlKN1nl6z9YMNXPDIrgvlv14m9Bf2qHWxWGKOzdbEbg4w-wbEQSIsMcjbjMQx2uHg-o6RAZr5gWpPvP9V1OJ_JGcWEkptR2IikMM8OUDtUFg7nRTbls_GQXxMghyQcbkFLSmbZ4yjBUU9_CprgufMuohZU7KdNWCz4x_gGo5cj9rMLxunJdbwl9oRJi8_nxisZhXsJUMMhBMLdY18n1OlmthMk0jGUus6inPhwZ1wSQ-jcr5LE1dZAOYilAaMKcS5YU2AiAf7STqu7opVvZvncs5AIPydSLD_v0mHScDkfiOtV9TDn8gbptTLf9Q52RlHPYivo3ym0GjR8ZFCR5n6ZMkw_qhg6OzdUdF_GeYcP8fD1mvvfkzh2kZ6D3iyGTZR3lvUXNEgspEXgbtTgn0Jc6Ns5H4dnwc7VtSh-DT4CtPaiKykGwWYwUa5_bXuNiiyQMtnHqJ7Bgt18dJIJdtvgvGrIqjswQJhPrghqlPfdyE-XesaduFmWh2_jNJMVksK1yskZ.LezvTgLft9dCpULpF6xznoD_spPxOV7bxIUtNR61j9o";

// Deliberately fixed key across all VUs to simulate retries / double-clicks
const FIXED_IDEMPOTENCY_KEY = "idem-test-key-001";

export default function () {
  const payload = JSON.stringify({
    tickets: 1,
    attendees: [
      {
        name: "Devan Chauhan",
        email: "delivered@resend.dev",
        contactNo: "9876543210",
      },
    ],
  });

  const params = {
    headers: {
      "Content-Type": "application/json",
      Cookie: USER_A_COOKIE,
      "idempotency-key": FIXED_IDEMPOTENCY_KEY,
    },
  };

  const res = http.post(
    `http://localhost:3000/api/events/${EVENT_ID}/book`,
    payload,
    params
  );

  let body = {};
  try {
    body = JSON.parse(res.body);
  } catch (_) {}

  console.log(
    `[VU ${__VU}] Status: ${res.status} | BookingID: ${body?.booking?.id ?? "none"} | Replay: ${Boolean(body?.idempotentReplay)}`
  );

  if (res.status === 201) {
    newBookings.add(1);
  } else if (res.status === 200 && body.idempotentReplay) {
    replayedBookings.add(1);
  } else {
    failedRequests.add(1);
  }

  check(res, {
    "status is 201 or 200": (r) => r.status === 201 || r.status === 200,
    "returns a booking id": () => Boolean(body?.booking?.id),
  });
}