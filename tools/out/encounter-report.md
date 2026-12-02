# Encounter solver report

| Encounter | Cap | Breaches | Banked | Taps | Tap beats | Bots at par |
| --- | --- | --- | --- | --- | --- | --- |
| A | 20 | 0 | 1 | 1 | 2 | 2/24 |
| B | 20 | 0 | 1 | 1 | 1 | 1/24 |
| EASY_A | 20 | 0 | 1 | 1 | 2 | 3/24 |
| EASY_B | 20 | 0 | 1 | 1 | 2 | 3/24 |
| U1 | 20 | 0 | 1 | 1 | 3 | 2/24 |
| U2 | 20 | 0 | 2 | 1 | 3 | 1/24 |
| U3 | 10 | 0 | 1 | 2 | 1, 8 | 0/24 |
| U4 | 10 | 0 | 1 | 2 | 2, 9 | 0/24 |

## A

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 1 | 0 | — | no | 0 |
| ready | 0 | 0 | 1 | 1 | no | 0 |
| fixed beat 1 | 0 | 0 | 1 | 1 | no | 0 |
| fixed beat 2 | 0 | 1 | 1 | 2 | yes | 0 |
| after riveter | 1 | 1 | 0 | — | no | 0 |
| last safe | 0 | 1 | 1 | 2 | yes | 0 |
| every 3 | 0 | 0 | 1 | 1 | no | 0 |
| every 3 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 3 from 3 | 1 | 1 | 2 | 3, 9 | no | 0 |
| every 4 | 0 | 0 | 1 | 1 | no | 0 |
| every 4 from 2 | 0 | 0 | 5 | 2, 6, 10, 14, 18 | no | 1 |
| every 4 from 3 | 1 | 0 | 5 | 3, 7, 11, 15, 19 | no | 1 |
| every 4 from 4 | 1 | 0 | 5 | 4, 8, 12, 16, 20 | no | 1 |
| every 5 | 0 | 0 | 1 | 1 | no | 0 |
| every 5 from 2 | 0 | 0 | 4 | 2, 7, 12, 17 | no | 1 |
| every 5 from 3 | 1 | 1 | 3 | 3, 8, 13 | no | 0 |
| every 5 from 4 | 1 | 1 | 2 | 4, 9 | no | 0 |
| every 5 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 | 0 | 0 | 1 | 1 | no | 0 |
| every 6 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 6 from 3 | 1 | 1 | 2 | 3, 9 | no | 0 |
| every 6 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 from 6 | 1 | 1 | 0 | — | no | 0 |

## B

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 1 | 0 | — | no | 0 |
| ready | 0 | 0 | 5 | 1, 5, 9, 13, 17 | no | 1 |
| fixed beat 1 | 0 | 1 | 1 | 1 | yes | 0 |
| fixed beat 2 | 0 | 0 | 1 | 2 | no | 0 |
| after riveter | 1 | 1 | 0 | — | no | 0 |
| last safe | 0 | 0 | 1 | 2 | no | 0 |
| every 3 | 0 | 1 | 2 | 1, 7 | no | 0 |
| every 3 from 2 | 0 | 0 | 1 | 2 | no | 0 |
| every 3 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 4 | 0 | 0 | 5 | 1, 5, 9, 13, 17 | no | 1 |
| every 4 from 2 | 0 | 0 | 1 | 2 | no | 0 |
| every 4 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 4 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 5 | 0 | 1 | 4 | 1, 6, 11, 16 | no | 0 |
| every 5 from 2 | 0 | 0 | 1 | 2 | no | 0 |
| every 5 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 5 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 0 | 4 | 5, 10, 15, 20 | no | 1 |
| every 6 | 0 | 1 | 2 | 1, 7 | no | 0 |
| every 6 from 2 | 0 | 0 | 1 | 2 | no | 0 |
| every 6 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 6 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 1 | 2 | 5, 11 | no | 0 |
| every 6 from 6 | 1 | 1 | 2 | 6, 12 | no | 0 |

## EASY_A

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 1 | 0 | — | no | 0 |
| ready | 0 | 0 | 5 | 1, 5, 9, 13, 17 | no | 1 |
| fixed beat 1 | 0 | 1 | 1 | 1 | yes | 0 |
| fixed beat 2 | 0 | 1 | 1 | 2 | yes | 0 |
| after riveter | 1 | 1 | 0 | — | no | 0 |
| last safe | 0 | 1 | 1 | 2 | yes | 0 |
| every 3 | 0 | 1 | 2 | 1, 7 | no | 0 |
| every 3 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 3 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 4 | 0 | 0 | 5 | 1, 5, 9, 13, 17 | no | 1 |
| every 4 from 2 | 0 | 0 | 5 | 2, 6, 10, 14, 18 | no | 1 |
| every 4 from 3 | 1 | 0 | 5 | 3, 7, 11, 15, 19 | no | 1 |
| every 4 from 4 | 1 | 0 | 5 | 4, 8, 12, 16, 20 | no | 1 |
| every 5 | 0 | 1 | 4 | 1, 6, 11, 16 | no | 0 |
| every 5 from 2 | 0 | 1 | 3 | 2, 7, 12 | no | 0 |
| every 5 from 3 | 1 | 1 | 2 | 3, 8 | no | 0 |
| every 5 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 1 | 0 | — | no | 0 |
| every 6 | 0 | 1 | 2 | 1, 7 | no | 0 |
| every 6 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 6 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 6 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 1 | 0 | — | no | 0 |
| every 6 from 6 | 1 | 1 | 0 | — | no | 0 |

## EASY_B

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 1 | 0 | — | no | 0 |
| ready | 0 | 0 | 2 | 1, 5 | no | 0 |
| fixed beat 1 | 0 | 1 | 1 | 1 | yes | 0 |
| fixed beat 2 | 0 | 1 | 1 | 2 | yes | 0 |
| after riveter | 1 | 1 | 0 | — | no | 0 |
| last safe | 0 | 1 | 1 | 2 | yes | 0 |
| every 3 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 3 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 3 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 4 | 0 | 0 | 2 | 1, 5 | no | 0 |
| every 4 from 2 | 0 | 0 | 5 | 2, 6, 10, 14, 18 | no | 1 |
| every 4 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 4 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 5 | 0 | 0 | 4 | 1, 6, 11, 16 | no | 1 |
| every 5 from 2 | 0 | 0 | 4 | 2, 7, 12, 17 | no | 1 |
| every 5 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 5 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 0 | 1 | 5 | no | 0 |
| every 6 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 6 from 2 | 0 | 1 | 2 | 2, 8 | no | 0 |
| every 6 from 3 | 1 | 0 | 1 | 3 | no | 0 |
| every 6 from 4 | 1 | 0 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 0 | 1 | 5 | no | 0 |
| every 6 from 6 | 1 | 1 | 2 | 6, 12 | no | 0 |

## U1

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 1 | 0 | — | no | 0 |
| ready | 1 | 0 | 5 | 1, 5, 9, 13, 17 | no | 0 |
| fixed beat 1 | 1 | 1 | 1 | 1 | no | 0 |
| fixed beat 2 | 0 | 1 | 1 | 2 | yes | 0 |
| after riveter | 0 | 1 | 1 | 3 | yes | 0 |
| last safe | 0 | 0 | 1 | 4 | no | 0 |
| every 3 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 3 from 2 | 0 | 1 | 3 | 2, 8, 14 | no | 0 |
| every 3 from 3 | 0 | 1 | 2 | 3, 9 | no | 0 |
| every 4 | 1 | 0 | 5 | 1, 5, 9, 13, 17 | no | 0 |
| every 4 from 2 | 0 | 0 | 2 | 2, 6 | no | 0 |
| every 4 from 3 | 0 | 0 | 5 | 3, 7, 11, 15, 19 | no | 1 |
| every 4 from 4 | 0 | 0 | 1 | 4 | no | 0 |
| every 5 | 0 | 0 | 2 | 1, 6 | no | 0 |
| every 5 from 2 | 0 | 0 | 4 | 2, 7, 12, 17 | no | 1 |
| every 5 from 3 | 0 | 0 | 4 | 3, 8, 13, 18 | no | 1 |
| every 5 from 4 | 0 | 0 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 0 | 1 | 5 | no | 0 |
| every 6 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 6 from 2 | 0 | 1 | 3 | 2, 8, 14 | no | 0 |
| every 6 from 3 | 0 | 1 | 2 | 3, 9 | no | 0 |
| every 6 from 4 | 0 | 0 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 0 | 1 | 5 | no | 0 |
| every 6 from 6 | 1 | 0 | 1 | 6 | no | 0 |

## U2

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 1 | 2 | 0 | — | no | 0 |
| ready | 1 | 0 | 5 | 1, 5, 9, 13, 17 | no | 0 |
| fixed beat 1 | 1 | 1 | 1 | 1 | no | 0 |
| fixed beat 2 | 0 | 1 | 1 | 2 | no | 0 |
| after riveter | 0 | 2 | 1 | 3 | yes | 0 |
| last safe | 0 | 1 | 1 | 4 | no | 0 |
| every 3 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 3 from 2 | 0 | 1 | 3 | 2, 8, 14 | no | 0 |
| every 3 from 3 | 0 | 2 | 2 | 3, 9 | no | 0 |
| every 4 | 1 | 0 | 5 | 1, 5, 9, 13, 17 | no | 0 |
| every 4 from 2 | 0 | 0 | 2 | 2, 6 | no | 0 |
| every 4 from 3 | 0 | 0 | 5 | 3, 7, 11, 15, 19 | no | 2 |
| every 4 from 4 | 0 | 0 | 5 | 4, 8, 12, 16, 20 | no | 1 |
| every 5 | 0 | 0 | 2 | 1, 6 | no | 0 |
| every 5 from 2 | 0 | 0 | 4 | 2, 7, 12, 17 | no | 1 |
| every 5 from 3 | 0 | 0 | 4 | 3, 8, 13, 18 | no | 2 |
| every 5 from 4 | 0 | 1 | 3 | 4, 9, 14 | no | 0 |
| every 5 from 5 | 1 | 1 | 2 | 5, 10 | no | 0 |
| every 6 | 0 | 1 | 3 | 1, 7, 13 | no | 0 |
| every 6 from 2 | 0 | 1 | 3 | 2, 8, 14 | no | 0 |
| every 6 from 3 | 0 | 2 | 2 | 3, 9 | no | 0 |
| every 6 from 4 | 0 | 1 | 2 | 4, 10 | no | 0 |
| every 6 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 from 6 | 1 | 1 | 1 | 6 | no | 0 |

## U3

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 2 | 1 | 0 | — | no | 0 |
| ready | 1 | 0 | 3 | 1, 5, 9 | no | 1 |
| fixed beat 1 | 1 | 1 | 1 | 1 | no | 0 |
| fixed beat 2 | 2 | 1 | 1 | 2 | no | 0 |
| after riveter | 1 | 1 | 1 | 4 | no | 0 |
| last safe | 1 | 0 | 2 | 2, 6 | no | 1 |
| every 3 | 0 | 0 | 2 | 1, 7 | no | 1 |
| every 3 from 2 | 1 | 1 | 2 | 2, 8 | no | 0 |
| every 3 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 4 | 1 | 0 | 3 | 1, 5, 9 | no | 1 |
| every 4 from 2 | 1 | 0 | 3 | 2, 6, 10 | no | 1 |
| every 4 from 3 | 1 | 0 | 2 | 3, 7 | no | 1 |
| every 4 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 5 | 0 | 0 | 2 | 1, 6 | no | 1 |
| every 5 from 2 | 1 | 0 | 2 | 2, 7 | no | 1 |
| every 5 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 5 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 | 0 | 0 | 2 | 1, 7 | no | 1 |
| every 6 from 2 | 1 | 1 | 2 | 2, 8 | no | 0 |
| every 6 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 6 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 from 6 | 2 | 1 | 0 | — | no | 0 |

## U4

| Policy | Breaches | Banked | Taps | Tap beats | At par | Stranded at cap |
| --- | --- | --- | --- | --- | --- | --- |
| forward | 2 | 1 | 0 | — | no | 0 |
| ready | 1 | 0 | 3 | 1, 5, 9 | no | 1 |
| fixed beat 1 | 2 | 1 | 1 | 1 | no | 0 |
| fixed beat 2 | 1 | 1 | 1 | 2 | no | 0 |
| after riveter | 0 | 0 | 2 | 2, 8 | no | 1 |
| last safe | 0 | 0 | 2 | 3, 7 | no | 1 |
| every 3 | 0 | 0 | 2 | 1, 7 | no | 1 |
| every 3 from 2 | 0 | 0 | 2 | 2, 8 | no | 1 |
| every 3 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 4 | 1 | 0 | 3 | 1, 5, 9 | no | 1 |
| every 4 from 2 | 1 | 0 | 3 | 2, 6, 10 | no | 1 |
| every 4 from 3 | 0 | 0 | 2 | 3, 7 | no | 1 |
| every 4 from 4 | 1 | 0 | 2 | 4, 8 | no | 1 |
| every 5 | 0 | 0 | 2 | 1, 6 | no | 1 |
| every 5 from 2 | 0 | 0 | 2 | 2, 7 | no | 1 |
| every 5 from 3 | 1 | 0 | 2 | 3, 8 | no | 1 |
| every 5 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 5 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 | 0 | 0 | 2 | 1, 7 | no | 1 |
| every 6 from 2 | 0 | 0 | 2 | 2, 8 | no | 1 |
| every 6 from 3 | 1 | 1 | 1 | 3 | no | 0 |
| every 6 from 4 | 1 | 1 | 1 | 4 | no | 0 |
| every 6 from 5 | 1 | 1 | 1 | 5 | no | 0 |
| every 6 from 6 | 2 | 1 | 0 | — | no | 0 |
