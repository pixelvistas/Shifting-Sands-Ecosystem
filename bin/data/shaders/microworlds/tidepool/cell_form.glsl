// Tide pool look: a cell's drawn form, shared by the contact pass
// (cell_contacts.comp) and the cell sprite (cell.vert), so both agree on
// where a cell's outline lies.
//
// A cell is drawn as an ellipse of radius R stretched along its heading by
// the species' aspect a (semi-axes R sqrt(a) along the heading and R / sqrt(a)
// across it, area kept), with
//   R = species radius (1 + grownSize (f - 1)) (1 - 0.2 dry),
// f the energy over the division energy (0 to 1) and dry the time on dry sand
// over dryTime (0 to 1).
//
// Contacts. For each touching neighbour a contact word records, in this
// cell's terms (units of its own R):
//   bits  0-9   direction to the neighbour, angle in 1/1024 turns
//   bits 10-19  meet: distance from the centre to the meeting line, 0 to 2
//   bits 20-29  press: how far the outline reaches past the meeting line, 0 to 1
//   bit  30     kin: the neighbour is of the same species
//   bit  31     present
// The meeting line is perpendicular to the line between the centres and
// divides the overlap of the two outlines in proportion to their reaches
// along that line, so the larger cell yields less.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

const uint MaxContacts = 6u;
const uint ContactPresent = 0x80000000u;
const uint ContactKin = 0x40000000u;

// Drawn radius (mm) before the stretch
float cellDrawRadius(float speciesRadius, float fed, float dry, float grownSize)
{
	return speciesRadius * (1.0 + grownSize * (fed - 1.0)) * (1.0 - 0.2 * dry);
}

// Distance from the centre to the outline along the unit direction dir, for an
// ellipse of radius r stretched by aspect along the unit heading e
float cellReach(float r, float aspect, vec2 e, vec2 dir)
{
	float along = dot(dir, e);
	float across = dir.x * e.y - dir.y * e.x;
	float a = r * sqrt(aspect), b = r / sqrt(aspect);
	return a * b / sqrt(b * b * along * along + a * a * across * across);
}

uint packContact(float angle, float meet, float press, bool kin)
{
	uint ua = uint(fract(angle / 6.2831853) * 1024.0) & 1023u;
	uint um = uint(clamp(meet / 2.0, 0.0, 1.0) * 1023.0 + 0.5);
	uint up = uint(clamp(press, 0.0, 1.0) * 1023.0 + 0.5);
	return ContactPresent | (kin ? ContactKin : 0u) | ua | (um << 10) | (up << 20);
}

// Unpacked contact: unit direction, meet and press in units of R
void unpackContact(uint w, out vec2 dir, out float meet, out float press, out bool kin)
{
	float angle = 6.2831853 * (float(w & 1023u) + 0.5) / 1024.0;
	dir = vec2(cos(angle), sin(angle));
	meet = 2.0 * float((w >> 10) & 1023u) / 1023.0;
	press = float((w >> 20) & 1023u) / 1023.0;
	kin = (w & ContactKin) != 0u;
}
