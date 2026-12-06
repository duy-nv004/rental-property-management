import axiosInstance from '../utils/axios';
import { createBuildingService } from './apiFactory';

export default createBuildingService(axiosInstance);
