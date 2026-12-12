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
const EVENT_ID = "6b1b49f52f559096c99684b3";

// 2. Paste authjs.session-token values from logged-in browser sessions
const USER_COOKIES = [
  "authjs.session-token=eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2Q0JDLUhTNTEyIiwia2lkIjoiLTFVWDl1NmNoVTVsWFFkN2ZtYkZjMC0yWHFxYmZXSjNibjdFNGQwUDdITGFCWlp1TFNEWGZCWkZnNjVmeHo1Uk1tTG14eEhvdG1yNDhySGdXbU9BRHcifQ..TAYgQJj8NQuWp9Zs9RLWmQ.Lba5wZSecjHgfYG21Cmrl9zLxmsTWEI2bJkRSo4mtvM9Zc-2fsoLlJCceCI_JPtIqIZEekrgg9ieF9-_Y0hOJA0n2d1cmFnurM-LNDOnGo3okfIltfsIX6ZpgjDJaEUAZyn3rLfW56QN4dxhxeXx3F5rVVkNTSTJcgRME6B_rshj0FEN3uRoNbWMBAvUD5Tp6oUX0Dft7a61HZP-AP6xRNwMvaIoeVI0H2iQZ3vvf7dpDPOrRicXLS6vkMTb7ocl9BY0u1jeXjBubDm2dbJPCxqWxAWd1uf4ZPYEnHinA8MmtlTHkw2c-jPAPosPYDdHmlH6bFbcHnqUWJtk9lliDarAdXGsPlURW1AAuVhqjM4kj5lSs9beKgVNYkAMzta3oWvl7VwpnaGcBVCIiVW5sdsRJR-LM8acncSgSlyl1-c12C0NO1GajO-ecmjY9zE-25Gf0nGz3dRwplXShDV1vZT7WHJMqRwoTtmyFlxU2KccAtnJwHf3lFO_Kk0o7jOwJvywo__OTekrin7d38tmWG2wxdY0oaczmOKwGkKSFWyG1kFpQi2pxJzyAhNVXQHNhlt3LxJ0X-_gWCfyl9C7AFO_0rj26UUjsFKf3kTmRAaumLzaeBnfgucu_O-3eLDo.fBSdgStSxQqOvQ-D3jnwyNBbXoAp1Ss3dLiCbiJzFPg",
  "authjs.session-token=eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2Q0JDLUhTNTEyIiwia2lkIjoiLTFVWDl1NmNoVTVsWFFkN2ZtYkZjMC0yWHFxYmZXSjNibjdFNGQwUDdITGFCWlp1TFNEWGZCWkZnNjVmeHo1Uk1tTG14eEhvdG1yNDhySGdXbU9BRHcifQ..S1TVsI3_kaJlpyR-qgmKSA.MaEnMEb531PW7ZlhqGlKDeIokG1aX97N4xwCL8GJTNycHj_YgEbT-iN2OYD1EJRNrijsPgSuMksfUWYzohQlhbSLY3S954q8T7exbKnokzzQ9EfVE4IBnCXs0Ek9El7JkYlP1QDXeEfoOLwbV6PjCQlURNwaEvFSNQsjScPXWwa90e-oDkh-MHF-1FJtG4tvX0C0MnSxVgY6oO11cCNEPJipJPCjE9ek5Eao2UBiY621RIw4XiNvkFx0b2E9DD1wuJsWOtxz70fxLRLa00VEKKdyT1I7OorwRS8rzCXf9x8.W3O-1NQ75zT9TxchEbf-MDE9nLLHhxrW2eL40j0XQG4",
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