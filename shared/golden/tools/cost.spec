app cost "Token cost" icon=coin tint=yellow size=m
number input_tokens "Input tokens" = 1000000
number output_tokens "Output tokens" = 200000
number input_price "Input price per million" = 1 unit=USD
number output_price "Output price per million" = 4 unit=USD
let input_cost = input_tokens * input_price / 1e6
let output_cost = output_tokens * output_price / 1e6
stat total "Total cost" = input_cost + output_cost unit=USD format=0.00
bar split "Cost split, USD" = [input_cost, output_cost] labels=["Input", "Output"] format=0.00
note "Default prices are placeholders. Enter the rates of your model."
suggest "show the cost over a month"
