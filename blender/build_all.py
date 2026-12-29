"""Rebuilds every model. Needs `pip install bpy` (Blender as a module)."""
import creatures
import plants
import props
import trees

for module in (trees, plants, props, creatures):
    module.build()
