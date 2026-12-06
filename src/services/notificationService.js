import axiosInstance from '../utils/axios';
import { createNotificationService } from './apiFactory';

export default createNotificationService(axiosInstance);
