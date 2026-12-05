app lora "LoRA trainable parameters" icon=layers tint=purple size=m
slider rank "Rank" 1..256 step=1 = 16
number d_in "Input dimension" = 4096
number d_out "Output dimension" = 4096
slider targets "Target matrices per layer" 1..7 step=1 = 4
slider layers "Layers" 1..128 step=1 = 32
stat params "Trainable parameters" = rank * (d_in + d_out) * targets * layers format=0
stat millions "In millions" = params / 1e6 unit=M format=0.00
note "Assumes every target matrix is d_in by d_out."
suggest "compare with the base model size"
