# Return Belt sound kit

Thirteen mono PCM WAVs, 16-bit at 44,100 Hz. The generator builds every note and impact from oscillators and seeded noise. Regenerate the kit from the repository root with `node tools/audio/render.mjs`.

## Music

At 100 BPM, a quarter note lasts 60 / 100 = 0.600 seconds (26,460 samples). One 1,200 ms belt beat spans two quarter notes. Eight bars of 4/4 span 32 quarter notes, 16 belt beats, or exactly 846,720 samples per stem.

Loop the whole file from sample 0 to 846,720 (exclusive) with no gap or added crossfade. Notes ring across the join. Start the stems on the same playback clock and unmute the bass and lead at their shift thresholds. When starting a layer mid-loop, seek to the groove’s current position. The straight belt accents fall on counts 1 and 3.

| WAV | Seconds | Linear gain | Trigger |
| --- | ---: | ---: | --- |
| [workshop-groove.wav](workshop-groove.wav) | 19.200 | 0.560 | Shifts 1–5. Start on the first belt beat. |
| [workshop-bass.wav](workshop-bass.wav) | 19.200 | 0.240 | Bring in from shift 3, in phase with the groove. |
| [workshop-lead.wav](workshop-lead.wav) | 19.200 | 0.170 | Bring in from shift 5, in phase with both lower layers. |

## Effects

Play these once per trigger. Set the listed linear gains on import or on the playback voices. Every source file peaks at −1.00 dBFS, so the gain settings establish the balance between layers.

| WAV | Seconds | Linear gain | Trigger |
| --- | ---: | ---: | --- |
| [latch-click.wav](latch-click.wav) | 0.140 | 0.135 | Tap accepted and lever armed. |
| [locked-buzz.wav](locked-buzz.wav) | 0.225 | 0.123 | Tap rejected during the pulse or rearm. |
| [riveter-slam.wav](riveter-slam.wav) | 0.330 | 0.141 | Riveter hits a raider. |
| [raider-kill.wav](raider-kill.wav) | 0.370 | 0.124 | A raider loses its last HP. |
| [bank-chime.wav](bank-chime.wav) | 0.440 | 0.119 | A bolt is credited at the door or by the chute net. |
| [scrap-thud.wav](scrap-thud.wav) | 0.280 | 0.141 | A bolt falls into the scrap chute. |
| [breach-alarm.wav](breach-alarm.wav) | 0.660 | 0.124 | A raider breaches the workshop door. |
| [shop-buy.wav](shop-buy.wav) | 0.300 | 0.121 | A defender purchase succeeds. |
| [one-star.wav](one-star.wav) | 0.600 | 0.114 | A star appears on the shift results screen. Play once per reveal. |
| [shift-complete.wav](shift-complete.wav) | 0.930 | 0.111 | The shift clears and the results screen opens. |

## Mix checks

The renderer reads back the PCM and checks the format, sample peaks, effect durations, and loop joins. Across the ten effects the raw full-cue K-weighted RMS spread is 2.11 dB. At the listed gains each effect measures -31.6 dBFS K-weighted RMS (within 0.1 dB). The groove alone measures -24.9 dBFS on the same scale.

The loudest music arrangement peaks at -4.33 dBFS. With two overlapping effects the worst-case sum stays at or below -1.32 dBFS. For more simultaneous cues, multiply the effects bus gain by 2 divided by the active cue count to keep the same headroom.
