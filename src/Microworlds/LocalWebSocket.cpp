/***********************************************************************
LocalWebSocket.cpp - a minimal WebSocket server on the loopback interface

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

// The socket headers come first: on Windows winsock2.h must precede windows.h,
// which openFrameworks' headers include.
#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#pragma comment(lib, "Ws2_32.lib")
typedef int socklen_t;
static int closeSocket(intptr_t s) { return closesocket((SOCKET)s); }
static const intptr_t BadSocket = (intptr_t)INVALID_SOCKET;
#define SEND_FLAGS 0
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>
#include <cerrno>
static int closeSocket(intptr_t s) { return close((int)s); }
static const intptr_t BadSocket = -1;
#define SEND_FLAGS MSG_NOSIGNAL
#endif

#include "LocalWebSocket.h"

#include <algorithm>
#include <chrono>
#include <cstring>

namespace {

// SHA-1 (FIPS 180-4), for the handshake's Sec-WebSocket-Accept only.
std::vector<uint8_t> sha1(const std::string& text)
{
	uint32_t h[5] = {0x67452301u, 0xEFCDAB89u, 0x98BADCFEu, 0x10325476u, 0xC3D2E1F0u};
	std::vector<uint8_t> m(text.begin(), text.end());
	const uint64_t bits = (uint64_t)m.size() * 8;
	m.push_back(0x80);
	while (m.size() % 64 != 56) m.push_back(0);
	for (int i = 7; i >= 0; --i) m.push_back((uint8_t)(bits >> (i * 8)));
	auto rol = [](uint32_t v, int n) { return (v << n) | (v >> (32 - n)); };
	for (size_t at = 0; at < m.size(); at += 64) {
		uint32_t w[80];
		for (int i = 0; i < 16; ++i)
			w[i] = (uint32_t)m[at + 4 * i] << 24 | (uint32_t)m[at + 4 * i + 1] << 16 | (uint32_t)m[at + 4 * i + 2] << 8 | m[at + 4 * i + 3];
		for (int i = 16; i < 80; ++i) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
		uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
		for (int i = 0; i < 80; ++i) {
			uint32_t f, k;
			if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999u; }
			else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1u; }
			else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDCu; }
			else { f = b ^ c ^ d; k = 0xCA62C1D6u; }
			const uint32_t t = rol(a, 5) + f + e + k + w[i];
			e = d; d = c; c = rol(b, 30); b = a; a = t;
		}
		h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e;
	}
	std::vector<uint8_t> out;
	for (uint32_t v : h) for (int i = 3; i >= 0; --i) out.push_back((uint8_t)(v >> (i * 8)));
	return out;
}

std::string base64(const std::vector<uint8_t>& in)
{
	static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	std::string out;
	for (size_t i = 0; i < in.size(); i += 3) {
		const uint32_t v = (uint32_t)in[i] << 16 | (i + 1 < in.size() ? (uint32_t)in[i + 1] << 8 : 0) | (i + 2 < in.size() ? in[i + 2] : 0);
		out += t[(v >> 18) & 63];
		out += t[(v >> 12) & 63];
		out += i + 1 < in.size() ? t[(v >> 6) & 63] : '=';
		out += i + 2 < in.size() ? t[v & 63] : '=';
	}
	return out;
}

std::string lower(std::string s)
{
	std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return (char)std::tolower(c); });
	return s;
}

} // namespace

bool LocalWebSocket::start(int port)
{
	stop();
#ifdef _WIN32
	WSADATA wsa;
	if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) { std::lock_guard<std::mutex> g(lock); error = "WSAStartup failed"; return false; }
#endif
	intptr_t s = (intptr_t)socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
	if (s == BadSocket) { std::lock_guard<std::mutex> g(lock); error = "socket() failed"; return false; }
	int yes = 1;
	setsockopt((decltype(socket(0, 0, 0)))s, SOL_SOCKET, SO_REUSEADDR, (const char*)&yes, sizeof(yes));
	sockaddr_in addr{};
	addr.sin_family = AF_INET;
	addr.sin_port = htons((uint16_t)port);
	addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
	if (bind((decltype(socket(0, 0, 0)))s, (sockaddr*)&addr, sizeof(addr)) != 0 || listen((decltype(socket(0, 0, 0)))s, 4) != 0) {
		closeSocket(s);
		std::lock_guard<std::mutex> g(lock);
		error = "port " + std::to_string(port) + " is in use or cannot be opened";
		return false;
	}
	listenSocket = s;
	listenPort = port;
	{ std::lock_guard<std::mutex> g(lock); error.clear(); }
	running = true;
	worker = std::thread(&LocalWebSocket::run, this);
	return true;
}

void LocalWebSocket::stop()
{
	if (!running.exchange(false)) return;
	if (worker.joinable()) worker.join();
	if (listenSocket != BadSocket && listenSocket != -1) closeSocket(listenSocket);
	listenSocket = -1;
	clientCount = 0;
}

std::string LocalWebSocket::lastError() const
{
	std::lock_guard<std::mutex> g(lock);
	return error;
}

void LocalWebSocket::publishBinary(std::vector<uint8_t> f)
{
	std::lock_guard<std::mutex> g(lock);
	frame = std::move(f);
	++frameSeq;
}

void LocalWebSocket::sendText(const std::string& text)
{
	std::lock_guard<std::mutex> g(lock);
	if (outText.size() < 256) outText.push_back(text);
}

std::vector<std::string> LocalWebSocket::takeMessages()
{
	std::lock_guard<std::mutex> g(lock);
	std::vector<std::string> out(inText.begin(), inText.end());
	inText.clear();
	return out;
}

void LocalWebSocket::run()
{
	typedef decltype(socket(0, 0, 0)) Sock;
	std::vector<Client> clients;
	std::vector<uint8_t> buf(65536);
	while (running) {
		fd_set rd;
		FD_ZERO(&rd);
		FD_SET((Sock)listenSocket, &rd);
		intptr_t top = listenSocket;
		for (auto& c : clients) { FD_SET((Sock)c.socket, &rd); top = std::max(top, c.socket); }
		timeval tv{0, 10000};
		const int ready = select((int)top + 1, &rd, nullptr, nullptr, &tv);
		if (ready > 0 && FD_ISSET((Sock)listenSocket, &rd)) {
			intptr_t s = (intptr_t)accept((Sock)listenSocket, nullptr, nullptr);
			if (s != BadSocket) {
				int yes = 1;
				setsockopt((Sock)s, IPPROTO_TCP, TCP_NODELAY, (const char*)&yes, sizeof(yes));
#ifdef _WIN32
				DWORD ms = 2000;
				setsockopt((Sock)s, SOL_SOCKET, SO_SNDTIMEO, (const char*)&ms, sizeof(ms));
#else
				timeval to{2, 0};
				setsockopt((Sock)s, SOL_SOCKET, SO_SNDTIMEO, (const char*)&to, sizeof(to));
#endif
				Client c;
				c.socket = s;
				clients.push_back(std::move(c));
			}
		}
		for (auto& c : clients) {
			if (c.socket == -1 || ready <= 0 || !FD_ISSET((Sock)c.socket, &rd)) continue;
			const int n = (int)recv((Sock)c.socket, (char*)buf.data(), (int)buf.size(), 0);
			if (n <= 0) { closeClient(c); continue; }
			if (!c.open) {
				c.request.append((const char*)buf.data(), n);
				if (c.request.size() > 16384) { closeClient(c); continue; }
				if (c.request.find("\r\n\r\n") != std::string::npos && !handshake(c)) { closeClient(c); continue; }
			} else {
				c.input.insert(c.input.end(), buf.begin(), buf.begin() + n);
				if (!parse(c)) closeClient(c);
			}
		}
		// What the main thread published since the last pass
		std::vector<uint8_t> f;
		uint64_t seq;
		std::deque<std::string> texts;
		{
			std::lock_guard<std::mutex> g(lock);
			seq = frameSeq;
			bool someoneBehind = false;
			for (auto& c : clients) someoneBehind |= c.open && c.sentFrame != seq;
			if (someoneBehind) f = frame;
			texts.swap(outText);
		}
		for (auto& c : clients) {
			if (c.socket == -1 || !c.open) continue;
			for (auto& t : texts)
				if (!sendFrame(c, 0x1, (const uint8_t*)t.data(), t.size())) break;
			if (c.socket != -1 && !f.empty() && c.sentFrame != seq) {
				if (sendFrame(c, 0x2, f.data(), f.size())) c.sentFrame = seq;
			}
		}
		clients.erase(std::remove_if(clients.begin(), clients.end(), [](const Client& c) { return c.socket == -1; }), clients.end());
		int open = 0;
		for (auto& c : clients) open += c.open ? 1 : 0;
		clientCount = open;
	}
	for (auto& c : clients) closeClient(c);
}

bool LocalWebSocket::handshake(Client& c)
{
	// Only the key matters here; the request must be an upgrade to a WebSocket.
	const std::string req = c.request.substr(0, c.request.find("\r\n\r\n"));
	const std::string low = lower(req);
	if (low.compare(0, 4, "get ") != 0 || low.find("upgrade: websocket") == std::string::npos) return false;
	const size_t k = low.find("sec-websocket-key:");
	if (k == std::string::npos) return false;
	size_t a = k + 18, b = req.find("\r\n", a);
	std::string key = req.substr(a, b == std::string::npos ? std::string::npos : b - a);
	key.erase(0, key.find_first_not_of(" \t"));
	key.erase(key.find_last_not_of(" \t") + 1);
	const std::string accept = base64(sha1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"));
	const std::string reply = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n";
	if (!sendAll(c, (const uint8_t*)reply.data(), reply.size())) return false;
	// Anything after the request is already the first frames
	const std::string rest = c.request.substr(c.request.find("\r\n\r\n") + 4);
	c.input.assign(rest.begin(), rest.end());
	c.request.clear();
	c.open = true;
	return parse(c);
}

bool LocalWebSocket::parse(Client& c)
{
	for (;;) {
		auto& in = c.input;
		if (in.size() < 2) return true;
		const bool fin = (in[0] & 0x80) != 0;
		const uint8_t op = in[0] & 0x0f;
		const bool masked = (in[1] & 0x80) != 0;
		uint64_t len = in[1] & 0x7f;
		size_t at = 2;
		if (len == 126) { if (in.size() < 4) return true; len = (uint64_t)in[2] << 8 | in[3]; at = 4; }
		else if (len == 127) { if (in.size() < 10) return true; len = 0; for (int i = 0; i < 8; ++i) len = len << 8 | in[2 + i]; at = 10; }
		if (!masked || len > (1u << 20)) return false;   // clients must mask; nothing this link expects is large
		if (in.size() < at + 4 + len) return true;
		const uint8_t* mask = &in[at];
		std::string payload((size_t)len, '\0');
		for (uint64_t i = 0; i < len; ++i) payload[(size_t)i] = (char)(in[at + 4 + i] ^ mask[i % 4]);
		in.erase(in.begin(), in.begin() + (ptrdiff_t)(at + 4 + len));
		if (op == 0x8) { sendFrame(c, 0x8, nullptr, 0); return false; }
		if (op == 0x9) { if (!sendFrame(c, 0xA, (const uint8_t*)payload.data(), payload.size())) return false; continue; }
		if (op == 0xA) continue;
		if (op == 0x1 || op == 0x0) {
			c.message += payload;
			if (c.message.size() > (1u << 20)) return false;
			if (fin) {
				std::lock_guard<std::mutex> g(lock);
				if (inText.size() < 1024) inText.push_back(c.message);
				c.message.clear();
			}
			continue;
		}
		// binary messages from clients are not part of the link: ignored
	}
}

bool LocalWebSocket::sendAll(Client& c, const uint8_t* data, size_t size)
{
	typedef decltype(socket(0, 0, 0)) Sock;
	while (size > 0) {
		const int n = (int)send((Sock)c.socket, (const char*)data, (int)std::min<size_t>(size, 1 << 20), SEND_FLAGS);
		if (n <= 0) return false;
		data += n;
		size -= (size_t)n;
	}
	return true;
}

bool LocalWebSocket::sendFrame(Client& c, uint8_t opcode, const uint8_t* data, size_t size)
{
	uint8_t head[10];
	size_t h = 0;
	head[h++] = (uint8_t)(0x80 | opcode);
	if (size < 126) head[h++] = (uint8_t)size;
	else if (size < 65536) { head[h++] = 126; head[h++] = (uint8_t)(size >> 8); head[h++] = (uint8_t)size; }
	else { head[h++] = 127; for (int i = 7; i >= 0; --i) head[h++] = (uint8_t)((uint64_t)size >> (i * 8)); }
	if (!sendAll(c, head, h) || (size && !sendAll(c, data, size))) { closeClient(c); return false; }
	return true;
}

void LocalWebSocket::closeClient(Client& c)
{
	if (c.socket != -1) closeSocket(c.socket);
	c.socket = -1;
	c.open = false;
}
