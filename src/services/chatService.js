import axiosInstance from '../utils/axios';
import { createChatService } from './apiFactory';

export default createChatService(axiosInstance);
