const socket = io("http://localhost:3000")
let currentRoomId = null;
const messagesByRoom = {};
socket.on("connect", () => {
    console.log("Client connected:", socket.id);
});

const handleRedirectRoom = (roomId) => {
    currentRoomId = roomId;
    console.log('room id>>', roomId);
    socket.emit("join-room", (roomId));
    const base = document.querySelector('.message-items');
    base.innerHTML = ''; // clear tin nhắn cũ

    // Render tin nhắn đã lưu cho room này
    if (messagesByRoom[roomId]) {
        messagesByRoom[roomId].forEach(m => {
            handleUpdateMessageDom(m.content, m.isSelf);
        });
    }
}

const handleUpdateMessageDom = (message, isSelf, avatar) => {
    const base = document.querySelector('.message-items');
    let html = `
                 <div class="message-item ${isSelf && 'me'}">
                            <img alt="${avatar || ''}">
                            <p>${message}</p>
                        </div>
                `;
    base.insertAdjacentHTML('beforeend', html);

    base.scrollTop = base.scrollHeight;
}
//handle listen message
socket.on("update-account-item", (data) => {
    console.log(data.roomId);
    const boxAccountItems = document.querySelector('.account-items');
    const accountItemCurrent = document.querySelector(`[data-userid="${data.roomId}"]`);

    if (accountItemCurrent) {
        accountItemCurrent.querySelector('.account-item-title p').innerText = data.message.data.content;
    }
    else {
        let newAccountItem = `
            <div class="account-item" onclick="handleRedirectRoom('${data.roomId}')" data-userid="${data.roomId}">
                        <div class="avatar">
                            <img src="" alt="">
                        </div>
                        <div class="account-item-title">
                            <h4>${data.message.data.dName}</h4>
                            <p>${data.message.data.content}</p>
                        </div>
                    </div>
            `;

        boxAccountItems.innerHTML += newAccountItem;
    }

    //handleUpdateMessageDom(data.message.data.content)
})

//handle listen message room 
socket.on("listen-message-room", (data) => {
    console.log('message room>>', data.roomId);
    if (!messagesByRoom[data.roomId]) messagesByRoom[data.roomId] = [];
    messagesByRoom[data.roomId].push({ content: data.message.data.content, isSelf: false });

    if (data.roomId === currentRoomId) {
        handleUpdateMessageDom(data.message.data.content);
    }
})


//handle send message 
const formSubmit = document.querySelector('#submit-message');
formSubmit.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = formSubmit.querySelector('#message');
    const message = input.value.trim();

    if (!message) return;

    socket.emit("send-message", { roomId: currentRoomId, message: message });

    if (!messagesByRoom[currentRoomId]) messagesByRoom[currentRoomId] = [];
    messagesByRoom[currentRoomId].push({ content: message, isSelf: true });
    handleUpdateMessageDom(message, true);
    input.value = '';
})