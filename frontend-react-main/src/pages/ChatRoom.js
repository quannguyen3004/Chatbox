import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { connect, disconnect, sendMessage } from '../services/chatService';
import { CALL_STATUS } from '../services/stringeeService';
import VideoCallUI from '../components/VideoCallUI';
import './ChatRoom.css'; 

const ChatRoom = () => {
  const { currentUser, logout, otherUsers, USERS } = useAuth();
  
  // Sửa: Server Haskell V1 của chúng ta là 1 phòng chat chung
  // Chúng ta sẽ vô hiệu hóa việc đổi phòng
  // const [currentRoomId] = useState('group_chat'); // Không cần thiết vì chỉ có 1 phòng
  
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [isWsConnected, setIsWsConnected] = useState(false); // Trạng thái kết nối
  
  const [callState, setCallState] = useState({
    status: CALL_STATUS.IDLE,
    participants: [],
  });
  
  const messagesEndRef = useRef(null);

  // Lắng nghe tin nhắn real-time
  useEffect(() => {
    // 1. Hàm callback khi nhận tin nhắn
    const handleNewMessage = (receivedMessage) => {
      // Thêm tin nhắn vào state
      // Server là nguồn tin cậy duy nhất (single source of truth)
      setMessages(prev => [...prev, receivedMessage]);
    };
    
    // 2. Hàm callback khi lỗi/mất kết nối
    const handleError = () => {
      setIsWsConnected(false);
      // Thêm 1 tin nhắn lỗi vào UI
      setMessages(prev => [...prev, {
        id: `err_${Date.now()}`, // Tạo id unique dựa trên timestamp
        senderId: 'user2',
        senderName: 'Bot (Hệ thống)',
        content: 'LỖI: Không thể kết nối tới Haskell WebSocket Server (ws://localhost:9160). Bạn đã chạy server backend chưa?',
        timestamp: new Date()
      }]);
    };
    
    // 3. Hàm callback khi kết nối thành công
    const handleOpen = () => {
        setIsWsConnected(true);
        setMessages(prev => [...prev, {
            id: `ok_${Date.now()}`, // Tạo id unique dựa trên timestamp
            senderId: 'user2',
            senderName: 'Bot (Hệ thống)',
            content: 'Đã kết nối thành công tới Haskell Server!',
            timestamp: new Date()
        }]);
    };

    // 4. Kết nối!
    connect(handleNewMessage, handleError, handleOpen);

    // 5. Cleanup: Ngắt kết nối khi component unmount
    return () => {
      disconnect();
    };
  }, []); // Chỉ chạy 1 lần

  // Cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);


  // Xử lý gửi tin nhắn
  const handleSendMessage = (e) => {
    e.preventDefault();
    if (newMessage.trim() === '' || !isWsConnected) return;

    const messageData = {
      senderId: currentUser.id,
      senderName: currentUser.name, 
      content: newMessage.trim(),
      timestamp: new Date().toISOString() // Gửi timestamp ISO 8601
    };

    // 1. Gửi tin nhắn qua WebSocket
    const sent = sendMessage(messageData);
    
    if (!sent) {
      // Thêm thông báo lỗi vào UI
      setMessages(prev => [...prev, {
        id: `err_send_${Date.now()}`,
        senderId: 'user2',
        senderName: 'Bot (Hệ thống)',
        content: 'Không thể gửi tin nhắn. Đang thử kết nối lại...',
        timestamp: new Date()
      }]);
      
      // Không xóa tin nhắn để người dùng có thể thử lại
      return;
    }
    
    // 2. KHÔNG TỰ THÊM VÀO UI
    // Chúng ta sẽ chờ server broadcast tin nhắn về
    // (kể cả tin của chính mình)
    // Đây là mô hình real-time chuẩn

    setNewMessage('');
  };

  // Xử lý cuộc gọi video
  const startGroupCall = async () => {
    setCallState({
      status: CALL_STATUS.CONNECTING,
      participants: otherUsers
    });
  };

  const endCall = () => {
    setCallState({
      status: CALL_STATUS.IDLE,
      participants: []
    });
  };
  const getRoomName = () => '# Kênh chung Haskell'; // Luôn là kênh chung


  return (
    <div className="chatroom-container">
      {/* 1. Thanh bên (Sidebar) */}
      <div className="sidebar">
        <div className="sidebar-header">
          <img src={currentUser.img} alt={currentUser.name} className="sidebar-avatar" />
          <div className="sidebar-user-info">
            <span className="sidebar-username">{currentUser.name}</span>
            {/* Cập nhật trạng thái kết nối */}
            <span className={`sidebar-status ${isWsConnected ? 'connected' : 'disconnected'}`}>
              {isWsConnected ? 'Đã kết nối Haskell' : 'Mất kết nối'}
            </span>
          </div>
        </div>
        
        <div className="sidebar-menu">
          <h4 className="sidebar-title">Kênh Chat</h4>
          <div className={`channel-item active`}>
            # Kênh chung Haskell
          </div>
        </div>
        <div className="sidebar-users">
           <h4 className="sidebar-title">Chat Riêng (Vô hiệu hóa)</h4>
           {otherUsers.map(user => (
               <div key={user.id} className="user-item disabled">
                 <img src={user.img} alt={user.name} className="user-item-avatar" />
                 <span>{user.name}</span>
               </div>
           ))}
        </div>

        <button onClick={logout} className="logout-button">
          Đăng xuất (Đổi Profile)
        </button>
      </div>

      {/* 2. Khung chat chính */}
      <div className="chat-area">
        <div className="chat-header">
          <h3>{getRoomName()}</h3>
            <button 
              onClick={startGroupCall} 
              className="call-button"
              disabled={callState.status !== CALL_STATUS.IDLE}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
              Gọi Video Nhóm (3 người)
            </button>
        </div>

        <div className="message-list">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`message-item ${msg.senderId === currentUser.id ? 'sent' : 'received'}`}
            >
              <img 
                src={USERS[msg.senderId]?.img} 
                alt={msg.senderName} 
                className="message-avatar" 
                title={msg.senderName}
              />
              <div className="message-content">
                <div className="message-sender">
                  {msg.senderName} 
                  <span className="message-timestamp">
                    {new Date(msg.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div className="message-bubble">
                  <p>{msg.content}</p>
                </div>
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSendMessage} className="message-input-form" id="chat-form">
          <input
            type="text"
            id="message-input"
            name="message"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={isWsConnected ? `Nhắn tin vào ${getRoomName()}` : 'Đang kết nối...'}
            className="message-input"
            disabled={!isWsConnected} // Tắt input nếu mất kết nối
            autoComplete="off" // Tắt tự động điền vì đây là chat
          />
          <button 
            type="submit" 
            id="send-button"
            name="send"
            className="send-button" 
            disabled={!newMessage.trim() || !isWsConnected}
          >
            Gửi
          </button>
        </form>
      </div>

      {/* 3. Giao diện Video Call (Không đổi) */}
      {callState.status !== CALL_STATUS.IDLE && (
        <VideoCallUI
          status={callState.status}
          participants={callState.participants}
          onEndCall={endCall}
        />
      )}
    </div>
  );
};

export default ChatRoom;