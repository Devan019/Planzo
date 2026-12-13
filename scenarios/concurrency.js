import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

const bookedCount = new Counter("booked_201_success");
const soldOutCount = new Counter("sold_out_409_rejected");
const otherCount = new Counter("other_responses");

export const options = {
  scenarios: {
    simultaneous_click: {
      executor: "shared-iterations",
      vus: 10,          // 10 concurrent users clicking Book at once
      iterations: 10,   // 10 total requests fired simultaneously
      maxDuration: "15s",
    },
  },
};

// 1. Replace with a PUBLISHED event ID that has availableSpots: 1 and future startDate/endDate
const EVENT_ID = "id";

// 2. Paste authjs.session-token values from logged-in browser sessions
const USER_COOKIES = [
  "authjs.session-token=token1",
  "authjs.session-token=token2",
];

export default function () {
  const cookie = USER_COOKIES[(__VU - 1) % USER_COOKIES.length];

  // Must match your validateBookEventInput schema
  const payload = JSON.stringify({
    tickets: 1,
    attendees: [
      {
        name: `Test User ${__VU}`,
        email: `testuser${__VU}@example.com`,
        contactNo: "9876543210", // Adjust if your validator requires +91 or specific length
      },
    ],
  });

  const params = {
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      // Optional: unique idempotency key per VU
      "idempotency-key": `k6-race-${EVENT_ID}-vu-${__VU}-${Date.now()}`,
    },
  };

  const res = http.post(
    `http://localhost:3000/api/events/${EVENT_ID}/book`,
    payload,
    params
  );

  if (res.status === 201) {
    bookedCount.add(1);
    console.log(`[VU ${__VU}] 201 BOOKED -> ${res.body}`);
  } else if (res.status === 409) {
    soldOutCount.add(1);
    console.log(`[VU ${__VU}] 409 SOLD OUT -> ${res.body}`);
  } else {
    otherCount.add(1);
    console.log(`[VU ${__VU}] STATUS ${res.status} -> ${res.body}`);
  }

  check(res, {
    "expected 201 or 409": (r) => r.status === 201 || r.status === 409,
  });
}