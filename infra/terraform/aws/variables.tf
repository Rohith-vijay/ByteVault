variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "ap-south-1" # Mumbai
}

variable "instance_type" {
  description = "EC2 size. 10 JVMs + Postgres need ~6 GB RAM, so t3.large (8 GB) is the smallest safe choice"
  type        = string
  default     = "t3.large"
}

variable "root_volume_gb" {
  description = "Root disk size (Docker images + Maven cache + Postgres data)"
  type        = number
  default     = 30
}

variable "repo_url" {
  description = "Public Git repository the instance clones and builds"
  type        = string
  default     = "https://github.com/Rohith-vijay/SRProductManager.git"
}

variable "repo_branch" {
  description = "Branch to deploy"
  type        = string
  default     = "review2-final"
}

variable "key_name" {
  description = "Existing EC2 key pair name for SSH. Leave empty to disable SSH (port 22 stays closed)"
  type        = string
  default     = ""
}

variable "ssh_cidr" {
  description = "CIDR allowed to SSH in (only used when key_name is set). Use your own IP, e.g. 203.0.113.7/32"
  type        = string
  default     = "0.0.0.0/32"
}

variable "eureka_cidr" {
  description = "CIDR allowed to open the Eureka dashboard on port 8761 (for the demo)"
  type        = string
  default     = "0.0.0.0/0"
}
