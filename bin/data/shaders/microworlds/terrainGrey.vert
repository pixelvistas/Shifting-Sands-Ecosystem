// terrainGrey - dim grey shading of a microworld height field (development view).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform mat4 modelViewProjectionMatrix;
in vec4 position;
in vec2 texcoord;
out vec2 uv;

void main()
{
	uv = texcoord;
	gl_Position = modelViewProjectionMatrix * position;
}
