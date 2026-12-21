import bpy
op = bpy.ops.export_scene.gltf
names = [p.identifier for p in op.get_rna_type().properties]
print("PROPS", ",".join(names))
