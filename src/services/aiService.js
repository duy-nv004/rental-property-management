import axiosInstance from '../utils/axios';
import { createAiService } from './apiFactory';

export default createAiService(axiosInstance);
