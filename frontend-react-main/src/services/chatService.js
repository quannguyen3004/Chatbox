// URL của server Haskell
const WS_URL = 'ws://localhost:9160';

let socket = null; // Biến giữ kết nối WebSocket
let messageCounter = 0; // Biến đếm để tạo ID duy nhất

// Tạo ID duy nhất cho tin nhắn
const generateUniqueId = (timestamp) => {
  messageCounter = (messageCounter + 1) % 10000; // Tránh số quá lớn
  return `${timestamp}_${messageCounter.toString().padStart(4, '0')}`;
};
let reconnectTimer = null; // Timer để kết nối lại
const RECONNECT_DELAY = 3000; // Thời gian chờ trước khi kết nối lại (3 giây)

// Lưu trữ các callback để sử dụng khi reconnect
let savedCallbacks = {
  onMessagesReceived: null,
  onConnectionError: null,
  onConnectionOpen: null
};

/**
 * Tạo ID phòng chat riêng tư (Giữ nguyên)
 */
export const getPrivateRoomId = (userId1, userId2) => {
  return [userId1, userId2].sort().join('_');
};

/**
 * Kết nối tới server WebSocket.
 * @param {function} onMessagesReceived - Callback để xử lý tin nhắn (BroadcastMessage)
 * @param {function} onConnectionError - Callback khi không thể kết nối
 * @param {function} onConnectionOpen - Callback khi kết nối thành công
 */
export const connect = (onMessagesReceived, onConnectionError, onConnectionOpen) => {
  // Nếu đã có kết nối hoạt động, không tạo kết nối mới
  if (socket && socket.readyState === WebSocket.OPEN) {
    console.log("[ChatService] Đã có kết nối WebSocket, không kết nối lại.");
    if (onConnectionOpen) {
      onConnectionOpen();
    }
    return;
  }

  // Lưu các callback để dùng cho việc kết nối lại
  savedCallbacks = {
    onMessagesReceived,
    onConnectionError,
    onConnectionOpen
  };

  // Xóa timer reconnect cũ nếu có
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  // Đóng kết nối cũ nếu có và không ở trạng thái OPEN
  if (socket) {
    socket.close();
    socket = null;
  }

  console.log(`[ChatService] Đang kết nối tới ${WS_URL}...`);
  
  try {
    socket = new WebSocket(WS_URL);
  } catch (error) {
    console.error("[ChatService] Lỗi tạo WebSocket:", error);
    scheduleReconnect();
    if (onConnectionError) {
      onConnectionError();
    }
    return;
  }

  // 1. Xử lý khi kết nối MỞ thành công
  socket.onopen = () => {
    console.log('[ChatService] Đã kết nối WebSocket tới Haskell Server.');
    if (onConnectionOpen) {
      onConnectionOpen();
    }
  };

  // 2. Xử lý khi NHẬN được tin nhắn từ server
  // Đây là phần real-time!
  socket.onmessage = (event) => {
    try {
      const wsMessage = JSON.parse(event.data);
      
      // Kiểm tra xem có phải là tin nhắn broadcast không
      if (wsMessage.tag === "BroadcastMessage") {
        const message = wsMessage.contents;
        
        // Chuyển đổi timestamp (Haskell gửi về dạng chuỗi ISO)
        const timestamp = new Date(message.timestamp);
        const messageWithTimestamp = {
          ...message,
          id: generateUniqueId(timestamp.getTime()), // Tạo ID duy nhất
          timestamp: timestamp // Chuyển thành đối tượng Date
        };
        
        // Gửi tin nhắn về cho ChatRoom
        onMessagesReceived(messageWithTimestamp);
      }
    } catch (error) {
      console.error("[ChatService] Lỗi khi parse tin nhắn từ server:", error);
    }
  };

  // 3. Xử lý khi kết nối ĐÓNG
  socket.onclose = (event) => {
    console.log(`[ChatService] WebSocket đóng với mã: ${event.code}, lý do: ${event.reason || 'không có lý do'}`);
    
    // Chỉ thông báo lỗi và thử kết nối lại nếu đóng không phải do chủ động (code !== 1000)
    if (event.code !== 1000) {
      if (savedCallbacks.onConnectionError) {
        savedCallbacks.onConnectionError();
      }
      socket = null;
      scheduleReconnect();
    } else {
      console.log('[ChatService] WebSocket đóng có chủ đích, không kết nối lại.');
      socket = null;
    }
  };

  // 4. Xử lý LỖI (ví dụ: không thể kết nối)
  socket.onerror = (error) => {
    console.error('[ChatService] Lỗi WebSocket:', error);
    if (savedCallbacks.onConnectionError) {
      savedCallbacks.onConnectionError();
    }
    // Không set socket = null ở đây vì onclose sẽ được gọi sau đó
  };
};

/**
 * Gửi tin nhắn mới tới server Haskell
 */
export const sendMessage = (messageData) => {
  if (!socket) {
    console.error("[ChatService] Không thể gửi: WebSocket chưa được khởi tạo.");
    return false;
  }

  if (socket.readyState !== WebSocket.OPEN) {
    console.error("[ChatService] Không thể gửi: WebSocket không ở trạng thái OPEN (status=" + socket.readyState + ")");
    return false;
  }
  
  try {
    // Gói tin nhắn chat vào WsMessage
    // Định dạng khớp với `FromJSON WsMessage` của Haskell:
    // data WsMessage = SendChatMessage ChatMessage | ...
    const wsMessage = {
      tag: "SendChatMessage",
      contents: messageData
    };

    // Gửi đi dưới dạng JSON
    socket.send(JSON.stringify(wsMessage));
    return true;
  } catch (error) {
    console.error("[ChatService] Lỗi gửi tin nhắn:", error);
    return false;
  }
};

/**
 * Đóng kết nối WebSocket
 */
/**
 * Lên lịch kết nối lại sau một khoảng thời gian
 */
const scheduleReconnect = () => {
  if (reconnectTimer) return; // Đã có timer đang chạy

  console.log(`[ChatService] Sẽ thử kết nối lại sau ${RECONNECT_DELAY}ms...`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      console.log('[ChatService] Đang thử kết nối lại...');
      connect(
        savedCallbacks.onMessagesReceived,
        savedCallbacks.onConnectionError,
        savedCallbacks.onConnectionOpen
      );
    }
  }, RECONNECT_DELAY);
};

/**
 * Đóng kết nối WebSocket và hủy việc tự động kết nối lại
 */
export const disconnect = () => {
  // Hủy timer reconnect nếu có
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  // Xóa các callback đã lưu
  savedCallbacks = {
    onMessagesReceived: null,
    onConnectionError: null,
    onConnectionOpen: null
  };

  // Đóng socket nếu đang mở
  if (socket) {
    socket.close();
    socket = null;
  }
};