# SPDX-License-Identifier: MIT
import json, re, subprocess
from pathlib import Path
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import confusion_matrix

rows = subprocess.check_output(['node','training/samples.cjs'], text=True).splitlines()
weights = []
for kind in (0,1):
    data = np.array([line.split(',')[1:] for line in rows if line.startswith(str(kind)+',')], float)
    y, x = data[:,0], data[:,1:]
    net = MLPClassifier(hidden_layer_sizes=(10,), activation='tanh', solver='lbfgs',
                        random_state=41, max_iter=1800, alpha=.4)
    net.fit(x[:4000], y[:4000])
    print(kind, confusion_matrix(y[4000:],net.predict(x[4000:])))
    weights.append([a.round(6).tolist() for a in (net.coefs_[0],net.intercepts_[0],
                    net.coefs_[1][:,0],net.intercepts_[1][0])])
path = Path('chip-model.js')
path.write_text(re.sub(r'const weights=.*;', 'const weights='+json.dumps(weights,separators=(',',':'))+';',path.read_text()))
