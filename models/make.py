"""blender -b -P models/make.py -- <machine> [--preview file.png hdri x,y,z x,y,z]"""
import sys, os, importlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

args = sys.argv[sys.argv.index("--") + 1 :]
name = args[0]
module = importlib.import_module(name)
module.build()
posed = getattr(module, "POSED", None)
if "--preview" in args:
    i = args.index("--preview")
    eye, look = ([float(v) for v in a.split(",")] for a in args[i + 3 : i + 5])
    kit.preview(args[i + 1], look, eye, args[i + 2], posed=posed)
else:
    kit.finish(name, posed=posed, size=getattr(module, "SIZE", 2048), reach=getattr(module, "REACH", 6))
