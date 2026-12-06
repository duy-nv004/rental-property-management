import axiosInstance from '../utils/axios';
import { createPublicService } from './apiFactory';

export default createPublicService(axiosInstance);
