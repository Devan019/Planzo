PS C:\Planzo> k6 run .\senarios\concurrency.js

         /\      Grafana   /‾‾/  
    /\  /  \     |\  __   /  /   
   /  \/    \    | |/ /  /   ‾‾\ 
  /          \   |   (  |  (‾)  |
 / __________ \  |_|\_\  \_____/ 


     execution: local
        script: .\senarios\concurrency.js
        output: -

     scenarios: (100.00%) 1 scenario, 10 max VUs, 45s max duration (incl. graceful stop):
              * simultaneous_click: 10 iterations shared among 10 VUs (maxDuration: 15s, gracefulStop: 30s)

INFO[0000] [VU 4] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 8] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Requested tickets exceed available seats."}}  source=console
INFO[0000] [VU 1] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 3] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 10] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 2] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 5] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 9] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0000] [VU 6] 409 SOLD OUT -> {"error":"Insufficient available spots for this event.","errors":{"tickets":"Only 0 spot(s) remaining."}}  source=console
INFO[0002] [VU 7] 201 BOOKED -> {"booking":{"id":"6b1d67bb3ba41a61657ecb29","userId":"6b1ba751259a5dedde1bee46","eventId":"6b1b49f52f559096c99684b3","totalTickets":1,"totalAmount":1999,"currency":"INR","status":"CONFIRMED","createdAt":"2026-12-12T15:26:51.336Z","updatedAt":"2026-12-12T15:26:51.336Z"},"tickets":[{"id":"6b1d67bb3ba41a61657ecb2a","bookingId":"6b1d67bb3ba41a61657ecb29","eventId":"6b1b49f52f559096c99684b3","userId":"6b1ba751259a5dedde1bee46","ticketCode":"TKT-2027-3EDMAPR9","status":"CONFIRMED","attendeeName":"Test User 7","attendeeEmail":"testuser7@example.com","attendeeContactNo":"9876543210","createdAt":"2026-12-12T15:26:51.365Z","updatedAt":"2026-12-12T15:26:51.365Z"}],"event":{"id":"6b1b49f52f559096c99684b3","availableSpots":0,"totalSpots":56}}  source=console


  █ TOTAL RESULTS 

    checks_total.......: 10      4.961792/s
    checks_succeeded...: 100.00% 10 out of 10
    checks_failed......: 0.00%   0 out of 10

    ✓ expected 201 or 409

    CUSTOM
    booked_201_success.............: 1      0.496179/s
    sold_out_409_rejected..........: 9      4.465613/s

    HTTP
    http_req_duration..............: avg=710.45ms min=518.79ms med=590.07ms max=1.97s p(90)=744.3ms  p(95)=1.35s
      { expected_response:true }...: avg=1.97s    min=1.97s    med=1.97s    max=1.97s p(90)=1.97s    p(95)=1.97s
    http_req_failed................: 90.00% 9 out of 10
    http_reqs......................: 10     4.961792/s

    EXECUTION
    iteration_duration.............: avg=750.73ms min=559.01ms med=629.75ms max=2.01s p(90)=783.94ms p(95)=1.39s
    iterations.....................: 10     4.961792/s
    vus............................: 1      min=1       max=1 
    vus_max........................: 10     min=10      max=10

    NETWORK
    data_received..................: 4.5 kB 2.3 kB/s
    data_sent......................: 11 kB  5.4 kB/s




running (02.0s), 00/10 VUs, 10 complete and 0 interrupted iterations
simultaneous_click ✓ [====================] 10 VUs  02.0s/15s  10/10 shared iters