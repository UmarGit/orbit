app schedule "Cosine LR schedule" icon=wave tint=graphite size=l
slider peak "Peak LR" 0.5..10 step=0.5 = 3 unit="e-4"
slider warmup "Warmup steps" 0..2000 step=50 = 500
slider total "Total steps" 1000..20000 step=500 = 10000
slider final "Final LR" 0..50 step=5 = 0 unit="%"
let min_lr = peak * final / 100
line lr "Learning rate, 1e-4" x=0..total y=if(x < warmup, peak * x / warmup, min_lr + (peak - min_lr) * 0.5 * (1 + cos(pi * (x - warmup) / (total - warmup))))
stat end "Final learning rate" = min_lr unit="e-4" format=0.00
note "Linear warmup to the peak, then cosine decay to the final LR."
suggest "show the warmup share"
