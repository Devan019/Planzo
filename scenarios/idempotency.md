PS C:\Planzo> k6 run .\senarios\idempotency.js

         /\      Grafana   /‾‾/  
    /\  /  \     |\  __   /  /   
   /  \/    \    | |/ /  /   ‾‾\ 
  /          \   |   (  |  (‾)  |
 / __________ \  |_|\_\  \_____/ 


     execution: local
        script: .\senarios\idempotency.js
        output: -

     scenarios: (100.00%) 1 scenario, 5 max VUs, 40s max duration (incl. graceful stop):
              * concurrent_double_click: 5 iterations shared among 5 VUs (maxDuration: 10s, gracefulStop: 30s)

INFO[0002] [VU 2] Status: 200 | BookingID: 6b1d70220344d7a81c4dffda | Replay: true  source=console
INFO[0002] [VU 1] Status: 200 | BookingID: 6b1d70220344d7a81c4dffda | Replay: true  source=console
INFO[0002] [VU 3] Status: 200 | BookingID: 6b1d70220344d7a81c4dffda | Replay: true  source=console
INFO[0002] [VU 4] Status: 200 | BookingID: 6b1d70220344d7a81c4dffda | Replay: true  source=console
INFO[0003] [VU 5] Status: 201 | BookingID: 6b1d70220344d7a81c4dffda | Replay: false  source=console


  █ TOTAL RESULTS 

    checks_total.......: 10      2.689102/s
    checks_succeeded...: 100.00% 10 out of 10
    checks_failed......: 0.00%   0 out of 10

    ✓ status is 201 or 200
    ✓ returns a booking id

    CUSTOM
    idempotent_replays.............: 4      1.075641/s
    new_bookings_created...........: 1      0.26891/s

    HTTP
    http_req_duration..............: avg=2.95s min=2.76s med=2.78s max=3.68s p(90)=3.32s p(95)=3.5s 
      { expected_response:true }...: avg=2.95s min=2.76s med=2.78s max=3.68s p(90)=3.32s p(95)=3.5s 
    http_req_failed................: 0.00%  0 out of 5
    http_reqs......................: 5      1.344551/s

    EXECUTION
    iteration_duration.............: avg=2.99s min=2.79s med=2.81s max=3.71s p(90)=3.35s p(95)=3.53s
    iterations.....................: 5      1.344551/s
    vus............................: 1      min=1      max=5
    vus_max........................: 5      min=5      max=5

    NETWORK
    data_received..................: 5.2 kB 1.4 kB/s
    data_sent......................: 6.1 kB 1.6 kB/s




running (03.7s), 0/5 VUs, 5 complete and 0 interrupted iterations
concurrent_double_click ✓ [==================] 5 VUs  03.7s/10s  5/5 shared iters
PS C:\Planzo> 