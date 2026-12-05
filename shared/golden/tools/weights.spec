app weights "Model weight memory" icon=memory tint=blue size=l
slider params "Parameters" 0.1..70 step=0.1 = 7 unit=B
select precision "Precision" fp32|bf16|fp16|int8|int4 = bf16
slider vram "GPU memory" 4..80 step=4 = 24 unit=GB
preset llama8 "Llama 3 8B" params=8 precision=bf16
preset llama70 "Llama 3 70B in int4" params=70 precision=int4
preset small_card "7B on a 16 GB card" params=7 precision=int8 vram=16
let bits = if(precision == "fp32", 32, if(precision == "int8", 8, if(precision == "int4", 4, 16)))
stat memory "Weight memory" = params * bits / 8 unit=GB format=0.0
check fits "Fits on the GPU" = memory <= vram unit=GB format=0.0
solve largest "Largest model that fits" = max params for memory <= vram unit=B format=0.0
bar compare "Memory by precision, GB" = params * [32, 16, 16, 8, 4] / 8 labels=["fp32", "bf16", "fp16", "int8", "int4"] format=0.0
note "Weights only. Activations, optimizer state and KV cache are extra. Approximate."
suggest "add an fp8 option"
