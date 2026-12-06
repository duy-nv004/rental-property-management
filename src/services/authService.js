import axiosInstance from '../utils/axios';
import { createAuthService } from './apiFactory';

export default createAuthService(axiosInstance);
