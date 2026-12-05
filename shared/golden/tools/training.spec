app training "Training plan" icon=clock tint=graphite size=m
number examples "Training examples" = 50000
slider batch "Batch size" 1..128 step=1 = 8
slider accum "Gradient accumulation" 1..64 step=1 = 4
slider epochs "Epochs" 1..10 step=1 = 3
number sps "Seconds per step" = 1.5 unit=s
stat steps "Optimizer steps" = ceil(examples / (batch * accum)) * epochs format=0
stat hours "Training time" = steps * sps / 3600 unit=h format=0.0
note "Seconds per step depends on your hardware. Measure it first. Approximate."
suggest "add the compute cost"
