import axiosInstance from '../utils/axios';
import { createAdminService } from './apiFactory';

export default createAdminService(axiosInstance);
