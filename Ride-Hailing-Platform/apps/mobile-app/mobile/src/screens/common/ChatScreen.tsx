import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { useAuthStore } from '../../store/authStore';
import { socketService } from '../../services/socket';
import { api } from '../../services/api';
import { formatTime } from '../../utils/format';

interface Message {
  id: string;
  rideId: string;
  senderId: string;
  senderType: 'rider' | 'driver';
  content: string;
  messageType: 'text' | 'location' | 'system';
  createdAt: string;
  read: boolean;
}

interface ChatParticipant {
  id: string;
  firstName: string;
  lastName: string;
  profilePhoto?: string;
  type: 'rider' | 'driver';
}

const QUICK_MESSAGES = [
  "I'm here",
  "On my way",
  "Running late",
  "Where are you?",
  "Be there in 2 min",
  "Can't find location",
];

export function ChatScreen({ route, navigation }: any) {
  const { rideId, participant } = route.params || {};
  const { user } = useAuthStore();

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [otherParticipant, setOtherParticipant] = useState<ChatParticipant | null>(participant || null);

  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    loadMessages();
    setupSocketListeners();

    return () => {
      cleanupSocketListeners();
    };
  }, [rideId]);

  const loadMessages = async () => {
    try {
      setIsLoading(true);
      const response = await api.get(`/rides/${rideId}/messages`);
      setMessages(response.data.messages || []);

      if (response.data.participant && !otherParticipant) {
        setOtherParticipant(response.data.participant);
      }

      // Mark messages as read
      await api.post(`/rides/${rideId}/messages/read`);
    } catch (error) {
      console.error('Failed to load messages:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const setupSocketListeners = () => {
    socketService.on('chat:message', handleNewMessage);
    socketService.on('chat:read', handleMessagesRead);
  };

  const cleanupSocketListeners = () => {
    socketService.off('chat:message', handleNewMessage);
    socketService.off('chat:read', handleMessagesRead);
  };

  const handleNewMessage = useCallback((data: { message: Message }) => {
    if (data.message.rideId === rideId) {
      setMessages((prev) => [...prev, data.message]);
      scrollToBottom();

      // Mark as read if from other user
      if (data.message.senderId !== user?.id) {
        api.post(`/rides/${rideId}/messages/read`);
      }
    }
  }, [rideId, user?.id]);

  const handleMessagesRead = useCallback((data: { rideId: string }) => {
    if (data.rideId === rideId) {
      setMessages((prev) =>
        prev.map((msg) => (msg.senderId === user?.id ? { ...msg, read: true } : msg))
      );
    }
  }, [rideId, user?.id]);

  const scrollToBottom = () => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const sendMessage = async (content: string) => {
    if (!content.trim() || isSending) return;

    setIsSending(true);
    const messageContent = content.trim();
    setInputText('');

    try {
      const response = await api.post(`/rides/${rideId}/messages`, {
        content: messageContent,
        messageType: 'text',
      });

      // Optimistically add the message
      const newMessage: Message = {
        id: response.data.message?.id || Date.now().toString(),
        rideId,
        senderId: user?.id || '',
        senderType: user?.role === 'driver' ? 'driver' : 'rider',
        content: messageContent,
        messageType: 'text',
        createdAt: new Date().toISOString(),
        read: false,
      };

      setMessages((prev) => [...prev, newMessage]);
      scrollToBottom();
    } catch (error) {
      console.error('Failed to send message:', error);
      setInputText(messageContent); // Restore text on failure
    } finally {
      setIsSending(false);
    }
  };

  const handleQuickMessage = (message: string) => {
    sendMessage(message);
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const isOwnMessage = item.senderId === user?.id;
    const showTimestamp =
      index === 0 ||
      new Date(item.createdAt).getTime() - new Date(messages[index - 1].createdAt).getTime() >
        300000; // 5 min gap

    if (item.messageType === 'system') {
      return (
        <View style={styles.systemMessage}>
          <Text style={styles.systemMessageText}>{item.content}</Text>
        </View>
      );
    }

    return (
      <View>
        {showTimestamp && (
          <Text style={styles.timestamp}>
            {formatTime(item.createdAt)}
          </Text>
        )}
        <View
          style={[
            styles.messageContainer,
            isOwnMessage ? styles.ownMessageContainer : styles.otherMessageContainer,
          ]}
        >
          <View
            style={[
              styles.messageBubble,
              isOwnMessage ? styles.ownMessageBubble : styles.otherMessageBubble,
            ]}
          >
            <Text
              style={[
                styles.messageText,
                isOwnMessage ? styles.ownMessageText : styles.otherMessageText,
              ]}
            >
              {item.content}
            </Text>
          </View>
          {isOwnMessage && (
            <View style={styles.readIndicator}>
              <Icon
                name={item.read ? 'checkmark-done' : 'checkmark'}
                size={14}
                color={item.read ? '#007AFF' : '#999'}
              />
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderHeader = () => (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
      >
        <Icon name="arrow-back" size={24} color="#1F2937" />
      </TouchableOpacity>
      <View style={styles.headerInfo}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>
            {otherParticipant?.firstName?.charAt(0) || '?'}
          </Text>
          <View style={styles.onlineIndicator} />
        </View>
        <View style={styles.headerTextContainer}>
          <Text style={styles.headerName}>
            {otherParticipant
              ? `${otherParticipant.firstName} ${otherParticipant.lastName?.charAt(0)}.`
              : 'Chat'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {otherParticipant?.type === 'driver' ? 'Your Driver' : 'Your Rider'}
          </Text>
        </View>
      </View>
      <TouchableOpacity
        style={styles.callButton}
        onPress={() => {
          // Navigate to call or open phone
        }}
      >
        <Icon name="call-outline" size={22} color="#007AFF" />
      </TouchableOpacity>
    </View>
  );

  const renderQuickMessages = () => (
    <View style={styles.quickMessagesContainer}>
      <FlatList
        horizontal
        data={QUICK_MESSAGES}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickMessagesList}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.quickMessageButton}
            onPress={() => handleQuickMessage(item)}
          >
            <Text style={styles.quickMessageText}>{item}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading messages...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {renderHeader()}

      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.messagesList}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={scrollToBottom}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Icon name="chatbubbles-outline" size={48} color="#D1D5DB" />
              <Text style={styles.emptyText}>No messages yet</Text>
              <Text style={styles.emptySubtext}>
                Send a message or use quick replies below
              </Text>
            </View>
          }
        />

        {renderQuickMessages()}

        <View style={styles.inputContainer}>
          <TextInput
            ref={inputRef}
            style={styles.textInput}
            placeholder="Type a message..."
            placeholderTextColor="#9CA3AF"
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[
              styles.sendButton,
              (!inputText.trim() || isSending) && styles.sendButtonDisabled,
            ]}
            onPress={() => sendMessage(inputText)}
            disabled={!inputText.trim() || isSending}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Icon name="send" size={20} color="#FFF" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#6B7280',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    padding: 4,
  },
  headerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
  },
  avatarContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFF',
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFF',
  },
  headerTextContainer: {
    marginLeft: 12,
  },
  headerName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  callButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBF5FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyboardAvoid: {
    flex: 1,
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexGrow: 1,
  },
  timestamp: {
    textAlign: 'center',
    fontSize: 12,
    color: '#9CA3AF',
    marginVertical: 12,
  },
  messageContainer: {
    marginBottom: 8,
    maxWidth: '80%',
  },
  ownMessageContainer: {
    alignSelf: 'flex-end',
  },
  otherMessageContainer: {
    alignSelf: 'flex-start',
  },
  messageBubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  ownMessageBubble: {
    backgroundColor: '#007AFF',
    borderBottomRightRadius: 4,
  },
  otherMessageBubble: {
    backgroundColor: '#FFF',
    borderBottomLeftRadius: 4,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  ownMessageText: {
    color: '#FFF',
  },
  otherMessageText: {
    color: '#1F2937',
  },
  readIndicator: {
    alignSelf: 'flex-end',
    marginTop: 2,
    marginRight: 4,
  },
  systemMessage: {
    alignItems: 'center',
    marginVertical: 12,
  },
  systemMessageText: {
    fontSize: 12,
    color: '#6B7280',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#6B7280',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#9CA3AF',
    marginTop: 4,
    textAlign: 'center',
  },
  quickMessagesContainer: {
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingVertical: 8,
  },
  quickMessagesList: {
    paddingHorizontal: 12,
    gap: 8,
  },
  quickMessageButton: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    marginRight: 8,
  },
  quickMessageText: {
    fontSize: 13,
    color: '#374151',
    fontWeight: '500',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 8,
    paddingBottom: Platform.OS === 'ios' ? 8 : 12,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  textInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1F2937',
    marginRight: 8,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
});
