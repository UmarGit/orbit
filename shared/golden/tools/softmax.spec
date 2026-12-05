app softmax "Softmax temperature" icon=flame tint=orange size=l
slider T "Temperature" 0.1..5 step=0.1 = 1
list logits "Logits" = [2, 1, 0.5, 0, -1]
let p = softmax(logits / T)
bar probs "Probabilities" = p labels=logits format=0.00
stat top "Top probability" = max(p) format=0.00
say odds "The top token wins about {round(top * 100)} of every 100 samples. Higher temperature flattens the odds."
dots picks "Samples that pick the top token, out of 100" = top * 100
suggest "add entropy"
