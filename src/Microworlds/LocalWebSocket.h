/***********************************************************************
LocalWebSocket.h - a minimal WebSocket server (RFC 6455) on the loopback
interface, for SILT's link to the microworld program

It accepts any number of clients on 127.0.0.1, sends each the binary frames
and text messages published from the main thread, and collects the text
messages the clients send. Only what the link needs is implemented: no
extensions, no fragmentation of outgoing messages, pings answered.
The network work runs on its own thread; every public method is safe to
call from the main thread.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

class LocalWebSocket
{
public:
	~LocalWebSocket() { stop(); }

	// Listen on 127.0.0.1:port. False (and lastError() says why) when the port cannot be opened.
	bool start(int port);
	void stop();

	bool listening() const { return running.load(); }
	int clients() const { return clientCount.load(); }
	int port() const { return listenPort; }
	std::string lastError() const;

	// The latest binary frame, sent to every client (a client that has not yet taken the
	// previous one gets only the latest: frames are states, not events).
	void publishBinary(std::vector<uint8_t> frame);
	// A text message, sent to every client in order.
	void sendText(const std::string& text);
	// Text messages received from clients since the last call, oldest first.
	std::vector<std::string> takeMessages();

private:
	struct Client {
		intptr_t socket = -1;
		bool open = false;            // the handshake is done
		std::string request;          // the handshake request read so far
		std::vector<uint8_t> input;   // bytes received and not yet parsed
		std::string message;          // a fragmented text message being assembled
		uint64_t sentFrame = 0;       // the binary frame sequence number it has
	};

	void run();
	bool handshake(Client& c);
	bool parse(Client& c);
	bool sendAll(Client& c, const uint8_t* data, size_t size);
	bool sendFrame(Client& c, uint8_t opcode, const uint8_t* data, size_t size);
	void closeClient(Client& c);

	std::thread worker;
	std::atomic<bool> running{false};
	std::atomic<int> clientCount{0};
	intptr_t listenSocket = -1;
	int listenPort = 0;

	mutable std::mutex lock;
	std::vector<uint8_t> frame;
	uint64_t frameSeq = 0;
	std::deque<std::string> outText;
	std::deque<std::string> inText;
	std::string error;
};
