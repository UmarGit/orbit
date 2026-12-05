app kvcache "KV cache size" icon=database tint=green size=l
slider layers "Layers" 1..128 step=1 = 32
slider kv_heads "KV heads" 1..64 step=1 = 8
select head_dim "Head dimension" 64|128|256 = 128
slider seq "Sequence length" 512..131072 step=512 = 8192
slider batch "Batch size" 1..64 step=1 = 1
select dtype "Cache precision" fp32|fp16|fp8 = fp16
number weights "Model weights" = 16 unit=GiB
let bytes = if(dtype == "fp32", 4, if(dtype == "fp8", 1, 2))
let total = 2 * layers * kv_heads * head_dim * seq * batch * bytes
stat gib "KV cache" = total / 1024^3 unit=GiB format=0.00
stat per_token "Per token" = total / (seq * batch) / 1024 unit=KiB format=0.0
stat need "GPU memory needed" = weights + gib unit=GiB format=0.0
flow memory "Where the memory goes" = weights, gib
note "Keys and values for every layer. Approximate, ignores paging overhead."
suggest "add an int4 cache option"
