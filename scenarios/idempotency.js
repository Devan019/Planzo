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

const EVENT_ID = "id";
const USER_A_COOKIE = "authjs.session-token=token";

// Deliberately fixed key across all VUs to simulate retries / double-clicks
const FIXED_IDEMPOTENCY_KEY = "idem-test-key-001";

export default function () {
  const payload = JSON.stringify({
    tickets: 1,
    attendees: [
      {
        name: "nname",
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