app metrics "Precision, recall and F1" icon=target tint=pink size=l
grid cm "Confusion matrix" rows="Actual yes"|"Actual no" cols="Predicted yes"|"Predicted no" = [80, 10, 20, 890]
let tp = at(cm, 0)
let fn = at(cm, 1)
let fp = at(cm, 2)
let tn = at(cm, 3)
stat precision "Precision" = tp / (tp + fp) format=0.000
stat recall "Recall" = tp / (tp + fn) format=0.000
stat f1 "F1" = 2 * precision * recall / (precision + recall) format=0.000
stat accuracy "Accuracy" = (tp + tn) / (tp + fp + fn + tn) format=0.000
heat shares "Share of all examples" = cm / sum(cm) cols=2 format=0.00
suggest "add specificity"
